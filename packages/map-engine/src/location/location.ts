/**
 * "Where I am" (spec 010): the dot, the circle of its accuracy and the camera that goes there.
 * The exact position stays in the map's memory: nothing here keeps it, and the camera is made from
 * a rounded one, which is what the address and the saved camera then say (FR-003, FR-004).
 */
import { blau, grafit } from '@ubac/design-tokens'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
} from 'maplibre-gl'
import { MAP_MIN_ZOOM, TILE_SIZE } from '../camera'
import { firstName, SLOPE_LAYER } from '../layers/slope-layer'

export const LOCATION_SOURCE = 'ubac-location'
export const LOCATION_DOT_LAYER = 'ubac-location-dot'

/** Where the camera goes: close enough to see the valley, far enough to keep the dot on screen. */
export const LOCATION_ZOOM = 12
/** The centre is rounded to this many parts of a degree: 0.01 degrees, some 1 km. */
const PARTS_PER_DEGREE = 100
/** A circle of poor accuracy is shown whole at this width, which the smallest screen has. */
const CIRCLE_PIXELS = 240
const EQUATOR_METRES = 40_075_016
const RING_POINTS = 64
/** The dot, in pixels: its blue disc, the white rim round it and the dark line outside. */
const DOT = { radius: 7, rim: 3, outline: 1.5 }

export interface Position {
  lng: number
  lat: number
  /** Radius in metres. */
  accuracy: number
}

const radians = (degrees: number) => (degrees * Math.PI) / 180
const rounded = (degrees: number) => Math.round(degrees * PARTS_PER_DEGREE) / PARTS_PER_DEGREE

export function locationCamera({ lng, lat, accuracy }: Position) {
  const center: [number, number] = [rounded(lng), rounded(lat)]
  const metres = EQUATOR_METRES * Math.cos(radians(center[1]))
  const fit = Math.log2((metres * CIRCLE_PIXELS) / (TILE_SIZE * 2 * Math.max(1, accuracy)))
  return { center, zoom: Math.min(LOCATION_ZOOM, Math.max(MAP_MIN_ZOOM, fit)) }
}

/**
 * How far in pixels from where `locationCamera` aims the dot can be drawn: the rounding of the
 * centre, which covers more pixels the further north, and the dot itself. Seen from above.
 */
export function locationReach({ center, zoom }: ReturnType<typeof locationCamera>): number {
  const degree = (TILE_SIZE * 2 ** zoom) / 360
  const rounding = (degree * 0.5) / PARTS_PER_DEGREE / Math.cos(radians(center[1]))
  return rounding + DOT.radius + DOT.rim + DOT.outline
}

/** A closed ring of points `radius` metres from the position. */
export function accuracyRing(lng: number, lat: number, radius: number): [number, number][] {
  const north = (radius * 360) / EQUATOR_METRES
  const east = north / Math.cos(radians(lat))
  const ring = Array.from({ length: RING_POINTS }, (_, i): [number, number] => {
    const angle = (2 * Math.PI * i) / RING_POINTS
    return [lng + east * Math.sin(angle), lat + north * Math.cos(angle)]
  })
  return [...ring, ring[0] as [number, number]]
}

/**
 * A blue disc with a white rim and a dark line round it, to stand out on any ground, and a ring with no fill: a tint over the slope colours would change
 * how they read (constitution I). Cold colours only.
 */
export function locationLayers(): LayerSpecification[] {
  const only = (geometry: 'LineString' | 'Point'): ExpressionSpecification => [
    '==',
    ['geometry-type'],
    geometry,
  ]
  const ring = { type: 'line', source: LOCATION_SOURCE, filter: only('LineString') } as const
  return [
    {
      ...ring,
      id: 'ubac-location-ring-casing',
      paint: { 'line-color': grafit[950], 'line-width': 4, 'line-opacity': 0.7 },
    },
    {
      ...ring,
      id: 'ubac-location-ring',
      paint: { 'line-color': blau[300], 'line-width': 1.5 },
    },
    {
      id: 'ubac-location-dot-outline',
      type: 'circle',
      source: LOCATION_SOURCE,
      filter: only('Point'),
      paint: {
        'circle-radius': DOT.radius + DOT.rim + DOT.outline,
        'circle-color': grafit[950],
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
    {
      id: LOCATION_DOT_LAYER,
      type: 'circle',
      source: LOCATION_SOURCE,
      filter: only('Point'),
      paint: {
        'circle-radius': DOT.radius,
        'circle-color': blau[500],
        'circle-stroke-width': DOT.rim,
        'circle-stroke-color': grafit[50],
        // On the ground point, round at any tilt and at one size near and far.
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
      },
    },
  ]
}

export function locationData({ lng, lat, accuracy }: Position) {
  const feature = <G>(geometry: G) => ({ type: 'Feature' as const, properties: {}, geometry })
  return {
    type: 'FeatureCollection' as const,
    features: [
      feature({ type: 'LineString' as const, coordinates: accuracyRing(lng, lat, accuracy) }),
      feature({ type: 'Point' as const, coordinates: [lng, lat] }),
    ],
  }
}

/** Draws the position under the names, now or once the style is parsed. Returns how to take it off. */
export function showLocation(map: MapLibreMap, position: Position): () => void {
  const add = () => {
    const data = locationData(position)
    const source = map.getSource<GeoJSONSource>(LOCATION_SOURCE)
    if (source) source.setData(data)
    else map.addSource(LOCATION_SOURCE, { type: 'geojson', data })
    const before = firstName(map)
    for (const layer of locationLayers()) {
      if (!map.getLayer(layer.id)) map.addLayer(layer, before)
    }
  }
  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)
  return () => {
    map.off('style.load', add)
    // A map that has been removed has no style left to take it from.
    if (!map.style) return
    for (const { id } of locationLayers()) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(LOCATION_SOURCE)) map.removeSource(LOCATION_SOURCE)
  }
}
