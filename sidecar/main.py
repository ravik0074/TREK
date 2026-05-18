"""
TREK California Destinations Sidecar
FastAPI service that aggregates CA vacation destinations from:
  1. OpenStreetMap Overpass API
  2. California State Parks (CA DPR ArcGIS)
  3. National Park Service API

GET /api/destinations  →  GeoJSON FeatureCollection
Results are cached in memory and refreshed every 24 hours.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("destinations")

NPS_API_KEY = os.getenv("NPS_API_KEY", "DEMO_KEY")
CACHE_TTL = 60 * 60 * 24  # 24 hours

app = FastAPI(title="TREK Destinations Sidecar", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

# ── In-memory cache ──────────────────────────────────────────────────────────
_cache: dict[str, Any] = {"data": None, "ts": 0.0}
_cache_lock = asyncio.Lock()

# ── Category colours (kept here for reference; real colours live in frontend) ─
CATEGORY_COLORS = {
    "national_park": "#16a34a",
    "state_park": "#0d9488",
    "museum": "#d97706",
    "attraction": "#2563eb",
    "viewpoint": "#7c3aed",
    "historic": "#e17055",
}

# ── OSM tag → category mapping ────────────────────────────────────────────────
OSM_TAG_CATEGORY: dict[tuple[str, str | None], str] = {
    ("tourism", "attraction"): "attraction",
    ("tourism", "viewpoint"): "viewpoint",
    ("tourism", "museum"): "museum",
    ("leisure", "nature_reserve"): "attraction",
    ("historic", None): "historic",   # any historic=* value
}


def _make_feature(
    name: str,
    category: str,
    source: str,
    lat: float,
    lng: float,
    description: str = "",
    url: str = "",
) -> dict:
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lng, lat]},
        "properties": {
            "name": name,
            "category": category,
            "source": source,
            "description": description,
            "lat": lat,
            "lng": lng,
            "url": url,
        },
    }


# ── 1. OpenStreetMap Overpass ─────────────────────────────────────────────────
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_QUERY = """
[out:json][timeout:60][maxsize:536870912];
area["ISO3166-2"="US-CA"]["boundary"="administrative"]["admin_level"="4"]->.ca;
(
  node["tourism"="attraction"](area.ca);
  node["tourism"="viewpoint"](area.ca);
  node["tourism"="museum"](area.ca);
  node["historic"](area.ca);
  node["leisure"="nature_reserve"](area.ca);
);
out 800;
""".strip()


async def fetch_osm(client: httpx.AsyncClient) -> list[dict]:
    log.info("Fetching OSM Overpass data …")
    try:
        r = await client.post(
            OVERPASS_URL,
            data={"data": OVERPASS_QUERY},
            timeout=90,
        )
        r.raise_for_status()
        elements = r.json().get("elements", [])
    except Exception as exc:
        log.warning("OSM fetch failed: %s", exc)
        return []

    features: list[dict] = []
    seen: set[str] = set()
    for el in elements:
        tags = el.get("tags", {})
        name = tags.get("name") or tags.get("name:en")
        if not name:
            continue
        lat = el.get("lat")
        lng = el.get("lon")
        if lat is None or lng is None:
            continue

        # Determine category
        category = "attraction"
        if tags.get("tourism") == "viewpoint":
            category = "viewpoint"
        elif tags.get("tourism") == "museum":
            category = "museum"
        elif tags.get("historic"):
            category = "historic"
        elif tags.get("tourism") == "attraction":
            category = "attraction"

        key = f"{lat:.5f},{lng:.5f}"
        if key in seen:
            continue
        seen.add(key)

        desc = tags.get("description") or tags.get("wikipedia") or ""
        url = tags.get("website") or tags.get("contact:website") or ""
        features.append(_make_feature(name, category, "openstreetmap", lat, lng, desc, url))

    log.info("OSM: %d features", len(features))
    return features


# ── 2. California State Parks (CA DPR ArcGIS) ────────────────────────────────
# CA DPR public ArcGIS FeatureService – park unit headquarters/entry points
CAPARK_URL = (
    "https://services.arcgis.com/P3UFNzGBQQm6BbKM/arcgis/rest/services/"
    "DPR_Park_Offices_public/FeatureServer/0/query"
)
CAPARK_PARAMS = {
    "where": "1=1",
    "outFields": "UNITNAME,UNITTYPE,ADDRESS,CITY",
    "returnGeometry": "true",
    "outSR": "4326",
    "f": "geojson",
    "resultRecordCount": "1000",
}


async def fetch_ca_parks(client: httpx.AsyncClient) -> list[dict]:
    log.info("Fetching CA State Parks data …")
    try:
        r = await client.get(CAPARK_URL, params=CAPARK_PARAMS, timeout=30)
        r.raise_for_status()
        geojson = r.json()
    except Exception as exc:
        log.warning("CA Parks fetch failed: %s", exc)
        return []

    features: list[dict] = []
    for feat in geojson.get("features", []):
        props = feat.get("properties", {}) or {}
        name = props.get("UNITNAME") or props.get("Name")
        if not name:
            continue
        geom = feat.get("geometry") or {}
        if geom.get("type") == "Point":
            coords = geom.get("coordinates", [])
            if len(coords) < 2:
                continue
            lng, lat = coords[0], coords[1]
        else:
            continue

        unit_type = (props.get("UNITTYPE") or "State Park").title()
        city = props.get("CITY") or ""
        desc = f"{unit_type}" + (f" — {city}" if city else "")
        features.append(_make_feature(name, "state_park", "ca_dpr", lat, lng, desc))

    log.info("CA Parks: %d features", len(features))
    return features


# ── 3. National Park Service API ─────────────────────────────────────────────
NPS_URL = "https://developer.nps.gov/api/v1/parks"


async def fetch_nps(client: httpx.AsyncClient) -> list[dict]:
    log.info("Fetching NPS data …")
    features: list[dict] = []
    start = 0
    limit = 50
    while True:
        try:
            r = await client.get(
                NPS_URL,
                params={
                    "stateCode": "CA",
                    "limit": limit,
                    "start": start,
                    "fields": "addresses,entranceFees,activities",
                    "api_key": NPS_API_KEY,
                },
                timeout=30,
            )
            r.raise_for_status()
            body = r.json()
        except Exception as exc:
            log.warning("NPS fetch failed: %s", exc)
            break

        parks = body.get("data", [])
        if not parks:
            break

        for park in parks:
            name = park.get("fullName") or park.get("name")
            if not name:
                continue

            # Coordinates
            lat_str = park.get("latitude", "")
            lng_str = park.get("longitude", "")
            try:
                lat = float(lat_str)
                lng = float(lng_str)
                if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                    raise ValueError
            except (ValueError, TypeError):
                continue

            desc = park.get("description", "")[:300]
            url = park.get("url", "")
            activities = [a.get("name", "") for a in (park.get("activities") or [])[:5]]
            fees = park.get("entranceFees") or []
            fee_desc = ""
            if fees:
                f = fees[0]
                fee_desc = f"{f.get('title','')}: ${f.get('cost','0')}"
            full_desc = desc
            if activities:
                full_desc += f" | Activities: {', '.join(activities)}"
            if fee_desc:
                full_desc += f" | {fee_desc}"

            features.append(
                _make_feature(name, "national_park", "nps", lat, lng, full_desc, url)
            )

        total = int(body.get("total", 0))
        start += limit
        if start >= total:
            break

    log.info("NPS: %d features", len(features))
    return features


# ── Aggregator ────────────────────────────────────────────────────────────────
async def build_destinations() -> dict:
    async with httpx.AsyncClient(
        headers={"User-Agent": "TREK-Destinations-Sidecar/1.0"},
        follow_redirects=True,
    ) as client:
        osm_task = asyncio.create_task(fetch_osm(client))
        ca_task = asyncio.create_task(fetch_ca_parks(client))
        nps_task = asyncio.create_task(fetch_nps(client))
        osm, ca, nps = await asyncio.gather(osm_task, ca_task, nps_task)

    all_features = nps + ca + osm  # NPS/state parks first so they cluster prominently
    log.info("Total features aggregated: %d", len(all_features))
    return {
        "type": "FeatureCollection",
        "features": all_features,
        "meta": {
            "counts": {
                "national_park": len(nps),
                "state_park": len(ca),
                "osm": len(osm),
            }
        },
    }


# ── Endpoint ──────────────────────────────────────────────────────────────────
@app.get("/api/destinations")
async def get_destinations():
    async with _cache_lock:
        now = time.monotonic()
        if _cache["data"] is None or (now - _cache["ts"]) > CACHE_TTL:
            log.info("Cache miss — refreshing destinations …")
            _cache["data"] = await build_destinations()
            _cache["ts"] = now
        else:
            log.debug("Cache hit")
    return JSONResponse(content=_cache["data"])


@app.get("/health")
async def health():
    cached = _cache["data"] is not None
    age = int(time.monotonic() - _cache["ts"]) if cached else None
    return {"status": "ok", "cached": cached, "cache_age_seconds": age}


# ── Background refresh on startup ─────────────────────────────────────────────
@app.on_event("startup")
async def startup_refresh():
    async def _bg():
        async with _cache_lock:
            _cache["data"] = await build_destinations()
            _cache["ts"] = time.monotonic()
    asyncio.create_task(_bg())
