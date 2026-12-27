import type { createWinterLayer } from '@ubac/map-engine/winter-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { GlacierNote } from './GlacierNote'
import { legendHeight } from './publishHeight'

export const WINTER_NOTE = "Simulated snow, not today's. It says nothing of depth or stability."
export const WINTER_ROCK_NOTE =
  'White does not mean skiable. Rock is an estimate from steepness, not a danger limit.'

/** The legend of the winter view. The layer is on the map while this is mounted. */
export function WinterView({ map }: { map: MapLibreMap | null }) {
  useEffect(() => {
    if (!map) return
    let layer: ReturnType<typeof createWinterLayer> | undefined
    let dropped = false
    import('@ubac/map-engine/winter-layer')
      .then((module) => {
        if (!dropped) layer = module.createWinterLayer(map)
      })
      .catch((error) => console.error('Cannot load the winter view:', error))
    return () => {
      dropped = true
      layer?.destroy()
    }
  }, [map])

  return (
    <section
      ref={legendHeight}
      className="legend legend--winter surface"
      aria-label="Winter legend"
    >
      <GlacierNote map={map} view="winter" />
      <h2 className="legend__title">Winter</h2>
      <p className="legend__note">{WINTER_NOTE}</p>
      <p className="legend__note">{WINTER_ROCK_NOTE}</p>
      <p className="legend__note">Forests and lakes are not drawn yet.</p>
      <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
        Avalanche bulletins
      </a>
    </section>
  )
}
