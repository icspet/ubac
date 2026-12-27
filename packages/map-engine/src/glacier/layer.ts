import { glacera, grafit } from '@ubac/design-tokens'
import type { FillLayerSpecification } from 'maplibre-gl'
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

/** Device pixels per CSS pixel of the hatch image, and its side in device pixels. */
const RATIO = 2
const SIDE = 32
/** Short level dashes in two rows, set apart, unlike the slanted stripes of "no data". */
const DASHES = [
  { x: 2, y: 6 },
  { x: 18, y: 22 },
] as const
const DASH = { width: 12, height: 3 }
/** A dark rim of one CSS pixel round each dash, so that it shows on bright relief too. */
const EDGE = RATIO
const TINT_ALPHA = 30
const DASH_ALPHA = 165
const EDGE_ALPHA = 150

const rgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

/** Whether a pixel is on a dash, or within `margin` pixels of one. */
const onDash = (x: number, y: number, margin = 0) =>
  DASHES.some(
    (d) =>
      x >= d.x - margin &&
      x < d.x + DASH.width + margin &&
      y >= d.y - margin &&
      y < d.y + DASH.height + margin,
  )

/** The hatch, drawn here so that its colours come from the tokens. */
export function glacierImage() {
  const [ice, dark] = [rgbOf(glacera), rgbOf(grafit[950])]
  const data = new Uint8Array(SIDE * SIDE * 4)
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const pixel = onDash(x, y)
        ? [...ice, DASH_ALPHA]
        : onDash(x, y, EDGE)
          ? [...dark, EDGE_ALPHA]
          : [...ice, TINT_ALPHA]
      data.set(pixel, (y * SIDE + x) * 4)
    }
  }
  return { width: SIDE, height: SIDE, data }
}

export function addGlacierImage(map: {
  addImage: (
    id: string,
    image: ReturnType<typeof glacierImage>,
    options: { pixelRatio: number },
  ) => unknown
}): void {
  map.addImage(GLACIER_IMAGE, glacierImage(), { pixelRatio: RATIO })
}

/**
 * The views whose ground the hatch can go on. It lies under every colour a view paints, so the
 * slope and the sun's shade cover it and keep their own colour. Elevation, Avalanche and Filter
 * paint half see-through or cool colours that it would tint, so it is not drawn there. In Aerial
 * the photo lies over it.
 */
export const glacierHatched = (view: MapViewId): boolean =>
  view === 'relief' || view === 'slope' || view === 'sun'

/** Hidden by its opacity, not its visibility: the map can still say that a glacier is in view. */
export function setGlaciers(
  map: { setPaintProperty: (layer: string, name: 'fill-opacity', value: number) => unknown },
  view: MapViewId,
): void {
  const opacity = glacierHatched(view) ? 1 : 0
  for (const id of glacierLayerIds()) map.setPaintProperty(id, 'fill-opacity', opacity)
}
