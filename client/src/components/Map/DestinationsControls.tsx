/**
 * DestinationsControls
 * Floating panel with:
 *  • Layer toggle (show/hide the entire destinations layer)
 *  • Category filter pills (per-category show/hide)
 *  • Loading / error states
 */
import { memo } from 'react'
import { CATEGORY_COLOR, CATEGORY_LABEL, type DestCategory } from './DestinationsLayer'

const ALL_CATEGORIES: DestCategory[] = [
  'national_park',
  'state_park',
  'museum',
  'attraction',
  'viewpoint',
  'historic',
]

interface Props {
  /** Is the destinations layer currently shown? */
  showLayer: boolean
  onToggleLayer: () => void
  /** Which categories are visible */
  activeCategories: Set<DestCategory>
  onToggleCategory: (cat: DestCategory) => void
  isLoading: boolean
  error: string | null
  featureCount: number
}

export const DestinationsControls = memo(function DestinationsControls({
  showLayer,
  onToggleLayer,
  activeCategories,
  onToggleCategory,
  isLoading,
  error,
  featureCount,
}: Props) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 14,
        right: 14,
        zIndex: 1000,
        background: 'rgba(255,255,255,0.97)',
        borderRadius: 14,
        boxShadow: '0 2px 16px rgba(0,0,0,0.12)',
        padding: '12px 14px',
        minWidth: 190,
        maxWidth: 230,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        border: '1px solid rgba(0,0,0,0.06)',
      }}
    >
      {/* ── Layer toggle header ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: showLayer ? 10 : 0,
          cursor: 'pointer',
          userSelect: 'none',
        }}
        onClick={onToggleLayer}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16 }}>🗺</span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#111827', lineHeight: 1 }}>
              CA Destinations
            </div>
            {showLayer && featureCount > 0 && (
              <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>
                {featureCount.toLocaleString()} places
              </div>
            )}
          </div>
        </div>

        {/* Toggle switch */}
        <div
          style={{
            width: 36,
            height: 20,
            borderRadius: 10,
            background: showLayer ? '#111827' : '#d1d5db',
            position: 'relative',
            transition: 'background 0.2s',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 2,
              left: showLayer ? 18 : 2,
              width: 16,
              height: 16,
              borderRadius: 8,
              background: '#fff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
              transition: 'left 0.2s',
            }}
          />
        </div>
      </div>

      {/* ── Loading / error ── */}
      {showLayer && isLoading && (
        <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', border: '2px solid #d1d5db', borderTopColor: '#6b7280', animation: 'spin 0.8s linear infinite' }} />
          Loading…
        </div>
      )}
      {showLayer && error && (
        <div style={{ fontSize: 11, color: '#dc2626', marginBottom: 8 }}>
          ⚠ {error}
        </div>
      )}

      {/* ── Category pills ── */}
      {showLayer && !isLoading && !error && (
        <>
          <div style={{ fontSize: 10, fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
            Filter by type
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {ALL_CATEGORIES.map(cat => {
              const active = activeCategories.has(cat)
              const color = CATEGORY_COLOR[cat]
              return (
                <button
                  key={cat}
                  onClick={() => onToggleCategory(cat)}
                  title={active ? `Hide ${CATEGORY_LABEL[cat]}` : `Show ${CATEGORY_LABEL[cat]}`}
                  style={{
                    padding: '3px 9px',
                    borderRadius: 20,
                    border: `1.5px solid ${color}`,
                    background: active ? color : 'transparent',
                    color: active ? '#fff' : color,
                    fontSize: 10,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                    fontFamily: 'inherit',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {CATEGORY_LABEL[cat]}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
})
