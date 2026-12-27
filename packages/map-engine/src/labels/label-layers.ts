import { grafit } from '@ubac/design-tokens'
import type {
  ExpressionSpecification,
  FillLayerSpecification,
  LayerSpecification,
  LineLayerSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import { NAME_FONT, NAME_FONT_BOLD, NAME_FONT_ITALIC } from './fonts'
import { lineLayers, lineNameLayers } from './line-layers'
import { PEAK_ICON } from './peak-icon'
import { PEAK_NAME_SIZE, peakSortKeyExpression, peakTextField } from './peak-label'
import { pisteGradeLayers } from './piste-grades'
import {
  BASEMAP_SOURCE,
  MUNTANYA_REGIONS,
  MUNTANYA_SOURCES,
  type MuntanyaRegion,
  mountainLayerId,
} from './sources'
import {
  BASEMAP_MIN_ZOOM,
  MAJOR_CITY,
  MAJOR_VILLAGE,
  MOUNTAIN_MIN_ZOOM,
  type MountainClass,
  PEAK_MIN_ZOOM,
  PITCHED_FROM,
  PLACE_MAX_CAMERA_DISTANCE,
  PLACE_MIN_ZOOM,
} from './zoom-bands'

/** The peak layer of each region: same style, its own archive. */
export const PEAK_LAYERS: Record<MuntanyaRegion, string> = {
  pyrenees: 'peak-label-pyrenees',
  alps: 'peak-label-alps',
}

/** The basemap place layers, by kind of place: each starts at the zoom of its band. */
export const PLACE_LAYERS = {
  city: 'basemap-place-city',
  town: 'basemap-place-town',
  village: 'basemap-place-village',
} as const

/**
 * Whether a MapLibre `error` event is the 404 of a missing label archive: the one failure the app
 * takes in silence, because the map carries on without names there (FR-011). Any other error of
 * a label source (a 5xx, a network failure, a corrupt archive) is not this and must be reported.
 * pmtiles reports a bad status as `Bad response code: <status>`.
 */
export function isMissingLabelArchive(event: object): boolean {
  // MapLibre adds `sourceId` to the error of a source, but its `ErrorEvent` type does not say so.
  const { sourceId, error } = event as { sourceId?: unknown; error?: unknown }
  const label =
    sourceId === BASEMAP_SOURCE || Object.values(MUNTANYA_SOURCES).includes(sourceId as string)
  return label && error instanceof Error && error.message.includes('Bad response code: 404')
}

/** `#rrggbb` token as `rgba(r, g, b, alpha)`: the colour stays the token's, with an opacity. */
function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const TEXT_COLOR = grafit[50]
const HALO_COLOR = withAlpha(grafit[950], 0.85)
const LINE_COLOR = grafit[300]
const HALO_WIDTH = 1.5

const textPaint = {
  'text-color': TEXT_COLOR,
  'text-halo-color': HALO_COLOR,
  'text-halo-width': HALO_WIDTH,
  'text-halo-blur': 0.5,
} as const

const kindIn = (...kinds: string[]): ExpressionSpecification => [
  'in',
  ['get', 'kind'],
  ['literal', kinds],
]

const isGeometry = (type: 'Polygon' | 'LineString'): ExpressionSpecification => [
  '==',
  ['geometry-type'],
  type,
]

/** A thin neutral line of the basemap, for roads and tracks (FR-007). */
function roadLayer(
  id: string,
  minzoom: number,
  filter: ExpressionSpecification,
  paint: LineLayerSpecification['paint'] = {},
): LineLayerSpecification {
  return {
    id,
    type: 'line',
    source: BASEMAP_SOURCE,
    'source-layer': 'roads',
    minzoom,
    filter,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': LINE_COLOR,
      'line-opacity': 0.55,
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 13, 1, 16, 1.5],
      ...paint,
    },
  }
}

/** Hides a place name far towards the horizon of a pitched map; peaks keep theirs (SC-007). */
const NEAR_CAMERA: ExpressionSpecification = [
  '<=',
  ['distance-from-camera'],
  PLACE_MAX_CAMERA_DISTANCE,
]

/** Below `MAJOR_CITY.untilZoom`, only the cities Protomaps already shows at its low zooms. */
const MAJOR_CITY_ONLY: ExpressionSpecification = [
  'any',
  ['>=', ['zoom'], MAJOR_CITY.untilZoom],
  ['<=', ['coalesce', ['get', 'min_zoom'], 99], MAJOR_CITY.maxMinZoom],
]

/** Below `MAJOR_VILLAGE.untilZoom`, only the villages with the most people, in a flat view. */
const MAJOR_VILLAGE_ONLY: ExpressionSpecification = [
  'any',
  ['>=', ['zoom'], MAJOR_VILLAGE.untilZoom],
  ['>=', ['pitch'], PITCHED_FROM],
  ['>=', ['coalesce', ['get', 'population_rank'], 0], MAJOR_VILLAGE.minRank],
]

function placeLayer(kind: keyof typeof PLACE_LAYERS, size: number): SymbolLayerSpecification {
  return {
    id: PLACE_LAYERS[kind],
    type: 'symbol',
    source: BASEMAP_SOURCE,
    'source-layer': 'places',
    minzoom: PLACE_MIN_ZOOM[kind],
    filter: [
      'all',
      ['==', ['get', 'kind'], 'locality'],
      ['==', ['get', 'kind_detail'], kind],
      NEAR_CAMERA,
      ...(kind === 'city' ? [MAJOR_CITY_ONLY] : []),
      ...(kind === 'village' ? [MAJOR_VILLAGE_ONLY] : []),
    ],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': [NAME_FONT_BOLD],
      'text-size': size,
      'text-max-width': 8,
      'text-padding': 4,
      'text-pitch-alignment': 'viewport',
      'text-rotation-alignment': 'viewport',
      // Protomaps ranks its places: a lower `sort_key` is a bigger place.
      'symbol-sort-key': ['coalesce', ['get', 'sort_key'], 0],
    },
    paint: textPaint,
  }
}

function peakLayer(region: MuntanyaRegion): SymbolLayerSpecification {
  return {
    id: PEAK_LAYERS[region],
    type: 'symbol',
    source: MUNTANYA_SOURCES[region],
    'source-layer': 'peak',
    minzoom: PEAK_MIN_ZOOM.top,
    filter: ['has', 'name'],
    layout: {
      // The triangle sits on the summit; the name goes under it and the elevation under the name.
      'icon-image': PEAK_ICON,
      'icon-pitch-alignment': 'viewport',
      'icon-rotation-alignment': 'viewport',
      'text-field': peakTextField(),
      'text-font': [NAME_FONT],
      'text-size': PEAK_NAME_SIZE,
      'text-line-height': 1.15,
      'text-max-width': 9,
      // Not `text-variable-anchor`: even with one anchor, MapLibre then moves every name on the CPU
      // on every frame, 12 % of the drawing time near Aneto (#179).
      'text-anchor': 'top',
      // Shrinks with the zoom as `text-padding` does, so the gap under the triangle stays the one
      // the variable anchor drew: about 0.61 + padding / text size. Change the three together.
      'text-radial-offset': ['interpolate', ['linear'], ['zoom'], 9, 1.025, 12, 0.825],
      'text-padding': ['interpolate', ['linear'], ['zoom'], 9, 6, 12, 3],
      // Always upright to the screen, whatever the pitch and bearing (FR-002).
      'text-pitch-alignment': 'viewport',
      'text-rotation-alignment': 'viewport',
      'symbol-sort-key': peakSortKeyExpression(),
    },
    paint: textPaint,
  }
}

/** Elevation first, the highest winning, for huts and passes: MapLibre places the lower key first. */
const ELEVATION_RANK: ExpressionSpecification = [
  '-',
  0,
  ['min', ['max', ['to-number', ['get', 'ele'], 0], 0], 9000],
]

const SECONDARY_COLOR = grafit[200]

interface PointClass {
  cls: Exclude<
    MountainClass,
    'valley' | 'lift' | 'lift-name' | 'piste' | 'piste-grade' | 'piste-name'
  >
  sourceLayer: string
  filter: ExpressionSpecification
  font: string
  size: number
  color?: string
  rank?: ExpressionSpecification
}

const tagIs = (tag: string, value: string): ExpressionSpecification => [
  'all',
  ['has', 'name'],
  ['==', ['get', tag], value],
]

/**
 * The other mountain names, bottom to top (a higher layer wins a collision). Each says the name
 * and nothing else: not the type, not whether it is open, never a word of advice (FR-008). Only
 * the glaciers are in italic.
 */
const POINT_CLASSES: readonly PointClass[] = [
  { cls: 'range', sourceLayer: 'range', filter: ['has', 'name'], font: NAME_FONT_BOLD, size: 15 },
  {
    cls: 'glacier',
    sourceLayer: 'glacier',
    filter: ['has', 'name'],
    font: NAME_FONT_ITALIC,
    size: 14,
  },
  { cls: 'ski-area', sourceLayer: 'ski_area', filter: ['has', 'name'], font: NAME_FONT, size: 14 },
  {
    cls: 'locality',
    sourceLayer: 'place',
    filter: tagIs('place', 'locality'),
    font: NAME_FONT,
    size: 13,
    color: SECONDARY_COLOR,
  },
  {
    cls: 'hamlet',
    sourceLayer: 'place',
    filter: tagIs('place', 'hamlet'),
    font: NAME_FONT,
    size: 14,
  },
  {
    cls: 'pass',
    sourceLayer: 'pass',
    filter: ['has', 'name'],
    font: NAME_FONT,
    size: 13,
    rank: ELEVATION_RANK,
  },
  {
    cls: 'wilderness-hut',
    sourceLayer: 'hut',
    filter: tagIs('tourism', 'wilderness_hut'),
    font: NAME_FONT,
    size: 13,
    rank: ELEVATION_RANK,
  },
  {
    cls: 'alpine-hut',
    sourceLayer: 'hut',
    filter: tagIs('tourism', 'alpine_hut'),
    font: NAME_FONT,
    size: 13,
    rank: ELEVATION_RANK,
  },
]

function pointLayer(point: PointClass, region: MuntanyaRegion): SymbolLayerSpecification {
  return {
    id: mountainLayerId(point.cls, region),
    type: 'symbol',
    source: MUNTANYA_SOURCES[region],
    'source-layer': point.sourceLayer,
    minzoom: MOUNTAIN_MIN_ZOOM[point.cls],
    filter: point.sourceLayer === 'place' ? ['all', point.filter, NEAR_CAMERA] : point.filter,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': [point.font],
      'text-size': point.size,
      'text-max-width': 8,
      'text-padding': 4,
      'text-pitch-alignment': 'viewport',
      'text-rotation-alignment': 'viewport',
      ...(point.rank ? { 'symbol-sort-key': point.rank } : {}),
    },
    paint: { ...textPaint, 'text-color': point.color ?? TEXT_COLOR },
  }
}

/**
 * The label layers, bottom to top: water, roads, tracks, lifts and pistes as thin neutral lines,
 * the names along lines (valleys, lifts, pistes), the other mountain names, the names of towns
 * and villages, then the peaks. Every colour is a brand token, none is a `risc` colour (SC-012).
 * The graded pistes, hidden at the start, are the one layer with grade colours (FR-022).
 * The style puts them above the slope layer.
 */
export function labelLayers(): LayerSpecification[] {
  const water: FillLayerSpecification = {
    id: 'basemap-water',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'water',
    minzoom: BASEMAP_MIN_ZOOM.water,
    filter: isGeometry('Polygon'),
    paint: { 'fill-color': grafit[800], 'fill-opacity': 0.5 },
  }
  const rivers: LineLayerSpecification = {
    id: 'basemap-rivers',
    type: 'line',
    source: BASEMAP_SOURCE,
    'source-layer': 'water',
    minzoom: BASEMAP_MIN_ZOOM.river,
    filter: ['all', isGeometry('LineString'), kindIn('river', 'stream', 'canal')],
    paint: {
      'line-color': grafit[500],
      'line-opacity': 0.6,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 14, 1.2],
    },
  }
  return [
    water,
    rivers,
    roadLayer('basemap-roads-major', BASEMAP_MIN_ZOOM.majorRoad, kindIn('highway', 'major_road')),
    roadLayer('basemap-roads-medium', BASEMAP_MIN_ZOOM.mediumRoad, kindIn('medium_road')),
    roadLayer('basemap-roads-minor', BASEMAP_MIN_ZOOM.minorRoad, kindIn('minor_road'), {
      'line-opacity': 0.4,
    }),
    roadLayer(
      'basemap-tracks',
      BASEMAP_MIN_ZOOM.track,
      ['all', kindIn('path'), ['==', ['get', 'kind_detail'], 'track']],
      { 'line-dasharray': [3, 2], 'line-opacity': 0.5 },
    ),
    ...MUNTANYA_REGIONS.flatMap(lineLayers),
    // Over both regions' grey lines, so that no grey dot lies on a colour.
    ...MUNTANYA_REGIONS.flatMap(pisteGradeLayers),
    ...MUNTANYA_REGIONS.flatMap(lineNameLayers),
    ...POINT_CLASSES.flatMap((point) =>
      MUNTANYA_REGIONS.map((region) => pointLayer(point, region)),
    ),
    placeLayer('city', 17),
    placeLayer('town', 16),
    placeLayer('village', 15),
    ...MUNTANYA_REGIONS.map(peakLayer),
  ]
}
