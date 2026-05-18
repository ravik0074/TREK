/**
 * DestinationsLayer
 * Renders California vacation destinations as coloured circle markers
 * on the Leaflet map. Each marker shows a popup with a "Plan a Trip" button
 * that creates a new TREK trip pre-filled with the destination.
 */
import { memo, useCallback } from 'react'
import { CircleMarker, Popup, useMap } from 'react-leaflet'
import { useNavigate } from 'react-router-dom'
import { tripsApi } from '../../api/client'

// ── Types ─────────────────────────────────────────────────────────────────────
export type DestCategory =
  | 'national_park'
  | 'state_park'
  | 'museum'
  | 'attraction'
  | 'viewpoint'
  | 'historic'

export interface DestinationFeature {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: {
    name: string
    category: DestCategory
    source: string
    description: string
    lat: number
    lng: number
    url: string
  }
}

export interface DestinationCollection {
  type: 'FeatureCollection'
  features: DestinationFeature[]
}

// ── Category colours ──────────────────────────────────────────────────────────
export const CATEGORY_COLOR: Record<DestCategory, string> = {
  national_park: '#16a34a',
  state_park: '#0d9488',
  museum: '#d97706',
  attraction: '#2563eb',
  viewpoint: '#7c3aed',
  historic: '#e17055',
}

export const CATEGORY_LABEL: Record<DestCategory, string> = {
  national_park: 'National Park',
  state_park: 'State Park',
  museum: 'Museum',
  attraction: 'Attraction',
  viewpoint: 'Viewpoint',
  historic: 'Historic',
}

const SOURCE_LABEL: Record<string, string> = {
  nps: 'National Park Service',
  ca_dpr: 'CA Dept. of Parks & Recreation',
  openstreetmap: 'OpenStreetMap',
}

// ── Individual marker ─────────────────────────────────────────────────────────
interface MarkerProps {
  feat: DestinationFeature
}

const DestMarker = memo(function DestMarker({ feat }: MarkerProps) {
  const { properties: p, geometry } = feat
  const [lng, lat] = geometry.coordinates
  const color = CATEGORY_COLOR[p.category] ?? '#6b7280'
  const navigate = useNavigate()

  const handlePlanTrip = useCallback(async () => {
    try {
      const result = await tripsApi.create({
        title: p.name,
        description: p.description?.slice(0, 200) || '',
        default_lat: p.lat,
        default_lng: p.lng,
      })
      if (result?.trip?.id) {
        navigate(`/trips/${result.trip.id}`)
      }
    } catch {
      // fallback: navigate to dashboard with prefill state
      navigate('/', { state: { prefillTrip: { title: p.name } } })
    }
  }, [p, navigate])

  const desc = p.description
    ? p.description.slice(0, 120) + (p.description.length > 120 ? '…' : '')
    : ''

  const sourceLabel = SOURCE_LABEL[p.source] || p.source

  return (
    <CircleMarker
      center={[lat, lng]}
      radius={7}
      pathOptions={{
        color: '#fff',
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.88,
      }}
    >
      <Popup
        minWidth={220}
        maxWidth={280}
        className="trek-dest-popup"
      >
        <div style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", padding: '2px 0' }}>
          {/* Category badge */}
          <span style={{
            display: 'inline-block',
            padding: '2px 8px',
            borderRadius: 20,
            background: color,
            color: '#fff',
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
            marginBottom: 6,
          }}>
            {CATEGORY_LABEL[p.category] ?? p.category}
          </span>

          {/* Name */}
          <div style={{ fontWeight: 700, fontSize: 14, color: '#111827', lineHeight: 1.3, marginBottom: 4 }}>
            {p.name}
          </div>

          {/* Description */}
          {desc && (
            <div style={{ fontSize: 12, color: '#4b5563', lineHeight: 1.5, marginBottom: 8 }}>
              {desc}
            </div>
          )}

          {/* Source */}
          <div style={{ fontSize: 10, color: '#9ca3af', marginBottom: 10 }}>
            Source: {sourceLabel}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              onClick={handlePlanTrip}
              style={{
                flex: 1,
                padding: '7px 10px',
                background: '#111827',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              ✈ Plan a Trip
            </button>
            {p.url && (
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '7px 10px',
                  background: '#f3f4f6',
                  color: '#374151',
                  border: 'none',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                Info ↗
              </a>
            )}
          </div>
        </div>
      </Popup>
    </CircleMarker>
  )
})

// ── Layer ─────────────────────────────────────────────────────────────────────
interface Props {
  data: DestinationCollection | null
  activeCategories: Set<DestCategory>
}

export const DestinationsLayer = memo(function DestinationsLayer({ data, activeCategories }: Props) {
  if (!data?.features?.length) return null

  const visible = data.features.filter(f =>
    activeCategories.has(f.properties.category as DestCategory)
  )

  return (
    <>
      {visible.map((feat, i) => (
        <DestMarker key={`dest-${i}`} feat={feat} />
      ))}
    </>
  )
})
