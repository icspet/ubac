import { type Colours, WINTER_SOURCE } from '@ubac/map-engine'
import type { createWinterLayer } from '@ubac/map-engine/winter-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { CcByLink } from './CcByLink'
import { STEEP_FACES_NOTE } from './filterNote'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LoadingColours } from './LoadingColours'
import { legendHeight } from './publishHeight'
import { UnknownKey } from './UnknownKey'
import { useReveal } from './useReveal'
import type { UnknownGround } from './useUnknownGround'
import { WinterNotes } from './WinterNotes'
import { winterStatus } from './winterStatus'

const COLOURS: Colours = { source: WINTER_SOURCE, layers: [[WINTER_SOURCE, 'raster-opacity']] }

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
export function WinterView({ map, unknown }: { map: MapLibreMap | null; unknown: UnknownGround }) {
  const { broken, retry } = useWinterLayer(map)
  const drawn = useReveal(map, COLOURS)
  const status = winterStatus(broken, unknown, drawn)
  const tryAgain = () => {
    retry()
    unknown.retry()
  }

  return (
    <section
      ref={legendHeight}
      className="legend legend--winter surface"
      aria-label="Winter legend"
    >
      <LegendBox>
        {/* First in the box, which hangs from its bottom: it comes and goes without moving what is
            under it. */}
        <div className="legend__trouble">
          <p className="legend__status" role="status">
            {status.said}
          </p>
          {status.retry && (
            <button type="button" className="retry-button legend__retry" onClick={tryAgain}>
              Try again
            </button>
          )}
        </div>
        <div className="legend__head">
          <h2 className="legend__title">Winter</h2>
          <Info label="Winter details">
            <p className="legend__note">{STEEP_FACES_NOTE}</p>
          </Info>
          <LoadingColours state={status.state} loading="Drawing" incomplete="Incomplete" />
        </div>
        {/* First, so that a low screen shows them without scrolling. */}
        <WinterNotes />
        <GlacierNote map={map} view="winter" />
        <ul className="legend__list">
          <UnknownKey>No data</UnknownKey>
        </ul>
        <p className="legend__note">
          Forest: ESA WorldCover 2021, <CcByLink />. Ground at sea level is not drawn.
        </p>
        <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
          Avalanche bulletins
        </a>
      </LegendBox>
    </section>
  )
}
