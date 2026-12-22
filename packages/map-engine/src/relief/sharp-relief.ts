/**
 * The finer shading (spec 009) is drawn only while the map is still: it asks for four times as many
 * tiles, which on the way to another region held back everything else by about 0.4 s. The style
 * has a second hillshade for it, which takes the place of the coarse one once its tiles are in.
 * The coarse one comes back for the length of a flight.
 */
import { ELEVATION_LAYER } from '../layers/elevation-layer'
import { FLIGHT } from '../reveal/reveal'

export const HILLSHADE_LAYER = 'hillshade'
export const SHARP_LAYER = 'hillshade-sharp'

/** The paint that makes a hillshade layer show, or draw nothing while its tiles come. */
export const HIDDEN_COLOUR = 'rgba(0, 0, 0, 0)'
const COLOURS = ['hillshade-highlight-color', 'hillshade-shadow-color', 'hillshade-accent-color']

export interface SharpMap {
  getPaintProperty: (layer: string, name: string) => unknown
  getLayoutProperty: (layer: string, name: string) => unknown
  setPaintProperty: (layer: string, name: string, value: unknown) => unknown
  setLayoutProperty: (layer: string, name: string, value: unknown) => unknown
  on: (type: string, listener: (event: object) => void) => unknown
  off: (type: string, listener: (event: object) => void) => unknown
}

/** Returns its stop. The sharp layer starts hidden. */
export function followSharpRelief(map: SharpMap): () => void {
  let state: 'coarse' | 'reading' | 'sharp' = 'coarse'
  // The colours of the style, read before anything hides them.
  let colours: unknown[] | undefined
  const paint = (layer: string, hidden: boolean) => {
    colours ??= COLOURS.map((name) => map.getPaintProperty(HILLSHADE_LAYER, name))
    for (const [i, name] of COLOURS.entries()) {
      // No paint transition: over 3D terrain only its first frame would be drawn.
      map.setPaintProperty(layer, `${name}-transition`, { duration: 0, delay: 0 })
      map.setPaintProperty(layer, name, hidden ? HIDDEN_COLOUR : colours[i])
    }
  }
  // `idle`: the map is still and has every tile it asked for.
  const onIdle = () => {
    if (state === 'coarse') {
      state = 'reading'
      paint(SHARP_LAYER, true)
      map.setLayoutProperty(SHARP_LAYER, 'visibility', 'visible')
    } else if (state === 'reading') {
      state = 'sharp'
      paint(SHARP_LAYER, false)
      // The elevation colours read the source of the coarse shading: hiding that layer would
      // make MapLibre read their tiles again, so there it only stops drawing.
      if (map.getLayoutProperty(ELEVATION_LAYER, 'visibility') === 'visible') {
        paint(HILLSHADE_LAYER, true)
      } else map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', 'none')
    }
  }
  const onMoveStart = (event: object) => {
    if (state === 'coarse' || !(FLIGHT in event)) return
    state = 'coarse'
    paint(HILLSHADE_LAYER, false)
    map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', 'visible')
    map.setLayoutProperty(SHARP_LAYER, 'visibility', 'none')
  }
  map.on('idle', onIdle)
  map.on('movestart', onMoveStart)
  return () => {
    map.off('idle', onIdle)
    map.off('movestart', onMoveStart)
  }
}
