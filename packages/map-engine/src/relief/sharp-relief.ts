/**
 * The finer shading (spec 009) is drawn only while the map is still: it asks for four times as many
 * tiles, which on the way to another region held back everything else by about 0.4 s. The style
 * has a second hillshade for it, which takes the place of the coarse one once its tiles are in.
 * The coarse one comes back for the length of a flight.
 */
import { FLIGHT } from '../reveal/reveal'

export const HILLSHADE_LAYER = 'hillshade'
export const SHARP_LAYER = 'hillshade-sharp'

/** The paint that makes a hillshade layer show, or draw nothing while its tiles come. */
export const HIDDEN_COLOUR = 'rgba(0, 0, 0, 0)'
const COLOURS = ['hillshade-highlight-color', 'hillshade-shadow-color', 'hillshade-accent-color']

export interface SharpMap {
  getPaintProperty: (layer: string, name: string) => unknown
  setPaintProperty: (layer: string, name: string, value: unknown) => unknown
  setLayoutProperty: (layer: string, name: string, value: unknown) => unknown
  on: (type: string, listener: (event: object) => void) => unknown
  off: (type: string, listener: (event: object) => void) => unknown
}

/** Returns its stop. The sharp layer starts hidden. */
export function followSharpRelief(map: SharpMap): () => void {
  let state: 'coarse' | 'reading' | 'sharp' = 'coarse'
  const paintSharp = (hidden: boolean) => {
    for (const name of COLOURS) {
      map.setPaintProperty(
        SHARP_LAYER,
        name,
        hidden ? HIDDEN_COLOUR : map.getPaintProperty(HILLSHADE_LAYER, name),
      )
    }
  }
  // `idle`: the map is still and has every tile it asked for.
  const onIdle = () => {
    if (state === 'coarse') {
      state = 'reading'
      paintSharp(true)
      map.setLayoutProperty(SHARP_LAYER, 'visibility', 'visible')
    } else if (state === 'reading') {
      state = 'sharp'
      paintSharp(false)
      map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', 'none')
    }
  }
  const onMoveStart = (event: object) => {
    if (state === 'coarse' || !(FLIGHT in event)) return
    state = 'coarse'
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
