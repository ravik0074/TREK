/**
 * useDestinations
 * Fetches the GeoJSON FeatureCollection from the local sidecar service and
 * manages loading / error state.  The sidecar itself handles 24-hour caching
 * so we fetch fresh on every mount (cheap — it's a local docker network call).
 */
import { useState, useEffect, useCallback } from 'react'
import type { DestinationCollection } from '../components/Map/DestinationsLayer'

const SIDECAR_URL = 'http://localhost:3001/api/destinations'

interface UseDestinationsResult {
  data: DestinationCollection | null
  isLoading: boolean
  error: string | null
  refetch: () => void
}

export function useDestinations(enabled: boolean): UseDestinationsResult {
  const [data, setData] = useState<DestinationCollection | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetch_ = useCallback(async () => {
    if (!enabled) return
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetch(SIDECAR_URL)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData(json as DestinationCollection)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load destinations')
    } finally {
      setIsLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    if (enabled && !data) {
      fetch_()
    }
  }, [enabled, data, fetch_])

  return { data, isLoading, error, refetch: fetch_ }
}
