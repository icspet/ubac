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
import { LegendTrouble } from './LegendTrouble'
import { LoadingColours } from './LoadingColours'
import { UnknownKey } from './UnknownKey'
import { useReveal } from './useReveal'
import type { UnknownGround } from './useUnknownGround'
import { ViewPanel } from './ViewPanel'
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
    <ViewPanel
      map={map}
      view="winter"
      label="Winter legend"
      slots={{
        title: 'Winter',
        grey: true,
        status: <LegendTrouble said={status.said} retry={status.retry && tryAgain} />,
        loading: <LoadingColours state={status.state} loading="Drawing" incomplete="Incomplete" />,
        details: <p className="legend__note">{STEEP_FACES_NOTE}</p>,
        note: <WinterNotes />,
        warning: <GlacierNote map={map} view="winter" />,
        strip: (
          <ul className="legend__list">
            <UnknownKey>No data</UnknownKey>
          </ul>
        ),
        source: (
          <p className="legend__note">
            Forest: ESA WorldCover 2021, <CcByLink />. Ground at sea level is not drawn.
          </p>
        ),
        links: (
          <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
            Avalanche bulletins
          </a>
        ),
      }}
      wide={(s) => (
        <LegendBox>
          {/* First in the box, which hangs from its bottom: it comes and goes without moving what
              is under it. */}
          {s.status}
          <div className="legend__head">
            <h2 className="legend__title">{s.title}</h2>
            <Info label="Winter details">{s.details}</Info>
            {s.loading}
          </div>
          {/* First, so that a low screen shows them without scrolling. */}
          {s.note}
          {s.warning}
          {s.strip}
          {s.source}
          {s.links}
        </LegendBox>
      )}
    />
  )
}
