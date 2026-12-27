import type { LayerSpecification, RasterSourceSpecification } from 'maplibre-gl'
import type { TileId } from '../slope/core'
import { FILTER_LAYER } from '../slope/filter-controls'
import { lngLatToTilePixel } from '../slope/point'
import {
  SLOPE_BASE_ZOOM,
  SLOPE_FINEST_ZOOM,
  SLOPE_MIN_ZOOM,
  SLOPE_PYRAMID_ZOOM,
} from '../slope/zooms'

export const SLOPE_SOURCE = 'ubac-slope'
export const SLOPE_LAYER = 'slope'

/** Raster source of precomputed class tiles, fed by `ubac-slope://` (see `slope/class-source.ts`). */
export function slopeSource(): RasterSourceSpecification {
  return {
    type: 'raster',
    tiles: ['ubac-slope://{z}/{x}/{y}'],
    tileSize: 512,
    // The archives hold z13 down to Zp. A pitched view still asks for lower zooms far away,
    // and those stop at Zp. The finer ones are painted from the elevation, and MapLibre
    // overzooms above.
    minzoom: SLOPE_PYRAMID_ZOOM,
    maxzoom: SLOPE_FINEST_ZOOM,
  }
}

/** The part of the map that says which tiles it draws. */
export interface TileCover {
  coveringTiles: (options: {
    tileSize: number
    minzoom: number
    maxzoom: number
    roundZoom: boolean
    terrain: unknown
  }) => { canonical: TileId }[]
  terrain?: unknown
  getLayer: (layer: string) => unknown
  getLayoutProperty: (layer: string, name: 'visibility') => unknown
}

/**
 * The zoom of the slope or filter tile over a point, for the point readout: the two are painted
 * alike (spec 003, FR-013). Far away in a tilted view it is coarser than near. It is z13, whose
 * pixels the readout reads, where the tile is coarser, where a slope tile `showsClasses`, and in
 * the views that paint neither.
 */
export function paintedSlopeZoom(
  map: TileCover,
  { lng, lat }: { lng: number; lat: number },
  showsClasses: (tile: TileId) => boolean,
): number {
  // A layer added with no visibility is visible.
  const shown = (layer: string) =>
    Boolean(map.getLayer(layer)) &&
    (map.getLayoutProperty(layer, 'visibility') ?? 'visible') === 'visible'
  const slope = shown(SLOPE_LAYER)
  if (!slope && !shown(FILTER_LAYER)) return SLOPE_BASE_ZOOM
  const {
    tiles: _,
    tileSize,
    minzoom,
    maxzoom,
  } = slopeSource() as Required<RasterSourceSpecification>
  const over = map
    .coveringTiles({
      tileSize,
      minzoom,
      maxzoom,
      roundZoom: true,
      // MapLibre reads it and does not type it (`filter-layer.ts` too).
      terrain: map.terrain ?? undefined,
    })
    .map((tile) => tile.canonical)
    .find((tile) => {
      const at = lngLatToTilePixel(lng, lat, tile.z)?.tile
      return at?.x === tile.x && at.y === tile.y
    })
  if (!over || (slope && showsClasses(over))) return SLOPE_BASE_ZOOM
  return Math.max(SLOPE_BASE_ZOOM, over.z)
}

/** Slope classes drawn over the terrain. Hidden by default; the Slope view shows it. */
export function slopeLayer(visible = false): LayerSpecification {
  return {
    id: SLOPE_LAYER,
    type: 'raster',
    source: SLOPE_SOURCE,
    minzoom: SLOPE_MIN_ZOOM,
    layout: { visibility: visible ? 'visible' : 'none' },
    // Classes are discrete: no blur across their borders, and no fade while panning.
    paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
  }
}

/** The first layer above the slope that is not one of the app's own: a line or a name of the map. */
export function firstAboveSlope(layerIds: string[]): string | undefined {
  return layerIds.slice(layerIds.indexOf(SLOPE_LAYER) + 1).find((id) => !id.startsWith('ubac-'))
}

/** The first of the basemap's symbols: what lies on the ground goes right under it. */
export function firstName(map: {
  getLayersOrder: () => string[]
  getLayer: (id: string) => { type: string } | undefined
}): string | undefined {
  const ids = map.getLayersOrder()
  return ids
    .slice(ids.indexOf(SLOPE_LAYER) + 1)
    .find((id) => !id.startsWith('ubac-') && map.getLayer(id)?.type === 'symbol')
}
