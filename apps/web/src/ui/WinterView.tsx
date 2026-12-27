import { type Colours, WINTER_MIN_ZOOM, WINTER_SOURCE } from '@ubac/map-engine'
import type { createWinterLayer } from '@ubac/map-engine/winter-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { GlacierNote } from './GlacierNote'
import { LoadingColours } from './LoadingColours'
import { legendHeight } from './publishHeight'
import { useReveal } from './useReveal'
import { useSlopeCoverage } from './useSlopeCoverage'
import { winterStatus } from './winterStatus'

export const WINTER_NOTE = "Simulated snow, not today's. It says nothing of depth or stability."
export const WINTER_ROCK_NOTE =
  'White does not mean skiable. Rock is an estimate from steepness, not a danger limit.'
const SOURCE_NOTE = 'Forest and water: ESA WorldCover 2021.'

const COLOURS: Colours = { source: WINTER_SOURCE, layers: [[WINTER_SOURCE, 'raster-opacity']] }

/** Where the view is drawn. Its code comes with the layer's. */
const covers = async (points: readonly (readonly [number, number])[], signal?: AbortSignal) =>
  (await import('@ubac/map-engine/winter-layer')).winterCoverage(points, signal)

/** The layer is there while this is mounted, and its code is loaded with it. */
function useWinterLayer(map: MapLibreMap | null) {
  const layer = useRef<ReturnType<typeof createWinterLayer>>(undefined)
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    if (!map) return
    let dropped = false
    import('@ubac/map-engine/winter-layer')
      .then((module) => {
        if (!dropped) layer.current = module.createWinterLayer(map)
      })
      .catch((error) => {
        console.error('Cannot load the winter view:', error)
        if (!dropped) setBroken(true)
      })
    return () => {
      dropped = true
      layer.current?.destroy()
      layer.current = undefined
    }
  }, [map])

  return { broken, retry: () => layer.current?.retry() }
}

/** The legend of the winter view. */
export function WinterView({ map }: { map: MapLibreMap | null }) {
  const { broken, retry } = useWinterLayer(map)
  const drawn = useReveal(map, COLOURS)
  const coverage = useSlopeCoverage(map, WINTER_MIN_ZOOM, covers)
  const status = winterStatus(broken, coverage, drawn)

  return (
    <section
      ref={legendHeight}
      className="legend legend--winter surface"
      aria-label="Winter legend"
    >
      {/* What scrolls on a very low screen. */}
      <div className="legend__scroll">
        {/* First in the box, which hangs from its bottom: it comes and goes without moving what is
            under it. */}
        <div className="legend__trouble">
          <p className="legend__status" role="status">
            {status.said}
          </p>
          {status.retry && (
            <button type="button" className="retry-button legend__retry" onClick={retry}>
              Try again
            </button>
          )}
        </div>
        <GlacierNote map={map} view="winter" />
        <div className="legend__head">
          <h2 className="legend__title">Winter</h2>
          <LoadingColours
            state={broken || coverage === 'zoomed-out' ? 'shown' : drawn}
            loading="Drawing"
            incomplete="Incomplete"
          />
        </div>
        <p className="legend__note">{WINTER_NOTE}</p>
        <p className="legend__note">{WINTER_ROCK_NOTE}</p>
        <p className="legend__note">{SOURCE_NOTE}</p>
        <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
          Avalanche bulletins
        </a>
      </div>
    </section>
  )
}
