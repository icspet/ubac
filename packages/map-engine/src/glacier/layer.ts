import { glacera, grafit } from '@ubac/design-tokens'
import type { FillLayerSpecification, Map as MapLibreMap, StyleImageInterface } from 'maplibre-gl'
import { GRADE_SOURCE_LAYER } from '../labels/piste-grades'
import {
  MUNTANYA_REGIONS,
  MUNTANYA_SOURCES,
  type MuntanyaRegion,
  mountainLayerId,
} from '../labels/sources'
import { MOUNTAIN_MIN_ZOOM } from '../labels/zoom-bands'
import type { MapViewId } from '../views'

/** The layer of `ubac-muntanya` with the surface of each glacier. Older archives have none. */
export const GLACIER_SOURCE_LAYER = 'glacier_area'
export const GLACIER_IMAGE = 'ubac-glacier-hatch'

/**
 * A light hatch, with no outline: nothing on it sets one part of the ice apart from another, as
 * there is no data on where crevasses are (spec 002, FR-023).
 */
export function glacierLayer(region: MuntanyaRegion): FillLayerSpecification {
  return {
    id: mountainLayerId('glacier-area', region),
    type: 'fill',
    source: MUNTANYA_SOURCES[region],
    'source-layer': GLACIER_SOURCE_LAYER,
    minzoom: MOUNTAIN_MIN_ZOOM.glacier,
    paint: {
      'fill-pattern': GLACIER_IMAGE,
      // Antialiasing would draw a line round the ice.
      'fill-antialias': false,
      // Over 3D terrain only the first frame of a transition would be drawn.
      'fill-opacity-transition': { duration: 0, delay: 0 },
    },
  }
}

/**
 * Whether a MapLibre `error` event says that a mountain archive was built before glacier areas or
 * graded pistes: it has no such layer, so none is drawn there, and that is not a failure.
 *
 * Remove it once both new archives are published: from then on it would hide one built without
 * them.
 */
export function isOlderMountainArchive(event: object): boolean {
  const { error } = event as { error?: unknown }
  return (
    error instanceof Error &&
    [GLACIER_SOURCE_LAYER, GRADE_SOURCE_LAYER].some((layer) =>
      error.message.startsWith(`Source layer "${layer}" does not exist on source`),
    )
  )
}

export const glacierLayerIds = (): string[] =>
  MUNTANYA_REGIONS.map((region) => glacierLayer(region).id)

/** Image pixels per CSS pixel, and the side of the image in CSS pixels. */
const RATIO = 4
const SIDE = 16
/** Short level dashes in staggered rows, unlike the slanted stripes of "no data". In CSS pixels. */
const DASH = { width: 6, height: 1.5 }
/** A dark rim round each dash, so that it shows on bright relief too. */
const EDGE = 1
const [ALONG, DOWN] = [SIDE / 2, SIDE / 4]
/**
 * The middles of the dashes in the image. The `old` ones fall where all of them did a zoom level
 * before, when the ground was half as wide, so a dash never leaves its place on the ice.
 */
const DASHES = [0, 1, 2, 3].flatMap((row) =>
  [0, 1].map((column) => ({
    x: (column + (row % 2) / 2) * ALONG,
    y: row * DOWN,
    old: row % 2 === 0 && column === row / 2,
  })),
)
const TINT_ALPHA = 30
const DASH_ALPHA = 165
const EDGE_ALPHA = 150
/** The image is drawn again this many times in a zoom level. */
const STEPS = 32

type Rgba = readonly [number, number, number, number]
const rgbOf = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
const TINT: Rgba = [...rgbOf(glacera), TINT_ALPHA]
const ICE: Rgba = [...rgbOf(glacera), DASH_ALPHA]
const RIM: Rgba = [...rgbOf(grafit[950]), EDGE_ALPHA]

/** From one colour to the other, each weighed by how much it covers. */
function blend(from: Rgba, to: Rgba, part: number): Rgba {
  const alpha = from[3] + (to[3] - from[3]) * part
  const mix = (i: 0 | 1 | 2) => (from[i] * from[3] * (1 - part) + to[i] * to[3] * part) / alpha
  return [mix(0), mix(1), mix(2), alpha]
}

/** The distance between two places on an image that repeats. */
const apart = (a: number, b: number) => {
  const d = Math.abs(a - b) % SIDE
  return Math.min(d, SIDE - d)
}

/**
 * The hatch at a point of a zoom level, 0 to 1, drawn here so that its colours come from the tokens.
 * MapLibre widens a pattern to twice its size along a level and then goes back at once. Here the
 * dashes shrink as it widens, so that they stay the same on screen, and new ones come up between
 * them: at 1 it looks as at 0 of the next level.
 */
export function glacierImage(within = 0) {
  const shrink = 2 ** within
  const [width, height, edge] = [DASH.width, DASH.height, EDGE].map((v) => v / shrink) as [
    number,
    number,
    number,
  ]
  const side = SIDE * RATIO
  const data = new Uint8Array(side * side * 4)
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const [x, y] = [(column + 0.5) / RATIO, (row + 0.5) / RATIO]
      let pixel = TINT
      for (const dash of DASHES) {
        const past = Math.max(apart(x, dash.x) - width / 2, apart(y, dash.y) - height / 2)
        if (past < edge) pixel = blend(TINT, past < 0 ? ICE : RIM, dash.old ? 1 : within)
      }
      data.set(pixel.map(Math.round), (row * side + column) * 4)
    }
  }
  return { width: side, height: side, data }
}

export function addGlacierImage(map: Pick<MapLibreMap, 'addImage' | 'getLayer' | 'getZoom'>): void {
  const step = () => {
    const zoom = map.getZoom()
    return Math.floor((zoom - Math.floor(zoom)) * STEPS)
  }
  /** Each one is drawn once: a slow phone would take a good part of a frame. */
  const images: ReturnType<typeof glacierImage>[] = []
  const imageAt = (at: number) => {
    images[at] ??= glacierImage(at / STEPS)
    return images[at]
  }
  let drawn = step()
  const image: StyleImageInterface = {
    ...imageAt(drawn),
    // MapLibre asks before it paints with the image.
    render() {
      const now = step()
      if (now === drawn) return false
      drawn = now
      image.data = imageAt(now).data
      return true
    },
  }
  map.addImage(GLACIER_IMAGE, image, { pixelRatio: RATIO })
  for (const id of glacierLayerIds()) {
    const layer = map.getLayer(id) as { getCrossfadeParameters?: () => object } | undefined
    // On a new zoom level MapLibre fades from the pattern at twice or half its size, and a tile
    // drawn on the 3D terrain meanwhile keeps that size.
    if (layer) layer.getCrossfadeParameters = () => ({ fromScale: 1, toScale: 1, t: 1 })
  }
}

/**
 * The views whose ground the hatch can go on. It lies under every colour a view paints, so the
 * slope and the sun's shade cover it and keep their own colour. Elevation, Avalanche and Filter
 * paint half see-through or cool colours that it would tint, so it is not drawn there. In Aerial
 * the photo lies over it.
 */
export const glacierHatched = (view: MapViewId): boolean =>
  view === 'relief' || view === 'slope' || view === 'sun' || view === 'winter'

/** Hidden by its opacity, not its visibility: the map can still say that a glacier is in view. */
export function setGlaciers(
  map: { setPaintProperty: (layer: string, name: 'fill-opacity', value: number) => unknown },
  view: MapViewId,
): void {
  const opacity = glacierHatched(view) ? 1 : 0
  for (const id of glacierLayerIds()) map.setPaintProperty(id, 'fill-opacity', opacity)
}
