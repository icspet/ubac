/**
 * The view as text, the one home of the format (spec 003, FR-006). It is the query of the page's
 * address, beside MapLibre's `#zoom/lat/lng/bearing/pitch` hash, which is not touched:
 *
 *   ?view=filter&slope=30-45&aspect=N,NE&elevation=2200-&point=42.63140,0.65630
 *
 * `view` is a map view's id. `point` is the marked point as latitude, longitude, while one is on
 * screen (spec 010, FR-008). The other three are written in the Filter view only. A range is
 * `from-to` with either end left open, or `any`. No `aspect` is every aspect, no `elevation` any
 * elevation, no `slope` the default. The device stores the filter in the same words.
 */
import { ASPECTS } from '../bulletin/read'
import { formatCamera } from '../camera'
import { MAX_LATITUDE } from '../slope/core'
import { DEFAULT_TERRAIN_FILTER, type TerrainFilter } from '../slope/filter'
import { allowsLimit, type FilterLimit } from '../slope/filter-controls'
import { type MapViewId, mapViews } from './index'

const VIEW = 'view'
const POINT = 'point'
/** Every parameter that is ours; any other one in the address is left as it is. */
const OURS = [VIEW, 'slope', 'aspect', 'elevation', POINT]

export interface LinkedPoint {
  lat: number
  lng: number
}

/** About a metre. */
const POINT_DECIMALS = 5
/** Near enough to read the ground around the point. */
const POINT_ZOOM = 12
const PAIR = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/

/** Latitude and longitude as they are written, in one world and with no "-0.00000". */
function written({ lat, lng }: LinkedPoint): [string, string] {
  const fixed = (degrees: number) =>
    (Number(degrees.toFixed(POINT_DECIMALS)) + 0).toFixed(POINT_DECIMALS)
  return [fixed(lat), fixed(((((lng + 180) % 360) + 360) % 360) - 180)]
}

/**
 * The place the written figures name, some metre from the one given. A pinned point is this one,
 * so that its card, its coordinates and its link all read the same pixel of the elevation data.
 */
export function roundPoint(point: LinkedPoint): LinkedPoint {
  const [lat, lng] = written(point).map(Number) as [number, number]
  return { lat, lng }
}

/** The point as it is shown and copied: "42.63140, 0.65630", latitude first, WGS84. */
export function formatCoordinates(point: LinkedPoint): string {
  return written(point).join(', ')
}

/** The point a query marks, or null where it marks none that can be on the map. */
export function readLinkedPoint(query: string): LinkedPoint | null {
  const match = PAIR.exec(new URLSearchParams(query).get(POINT) ?? '')
  if (!match) return null
  const [lat, lng] = [Number(match[1]), Number(match[2])]
  const onMap = Math.abs(lat) <= MAX_LATITUDE && Math.abs(lng) <= 180
  return onMap ? roundPoint({ lat, lng }) : null
}

/** Where a link with a point and no place opens: the hash of the map on it, flat and north up. */
export function pointHash({ lat, lng }: LinkedPoint): string {
  return formatCamera({ zoom: POINT_ZOOM, lat, lng, bearing: 0, pitch: 0 })
}

/** One end of a range: a number the panel's buttons can reach, or nothing. */
function readEnd(text: string, limit: FilterLimit): number | undefined | null {
  if (text === '') return undefined
  return /^\d+$/.test(text) && allowsLimit(limit, Number(text)) ? Number(text) : null
}

/** A `from-to` range, or null where it is not one the panel could have set. */
function readRange(text: string | null, from: FilterLimit, to: FilterLimit) {
  if (text === 'any') return [undefined, undefined] as const
  const ends = text?.split('-')
  if (ends?.length !== 2 || ends.every((end) => end === '')) return null
  const [low, high] = [readEnd(ends[0] ?? '', from), readEnd(ends[1] ?? '', to)]
  if (low === null || high === null) return null
  if (low !== undefined && high !== undefined && low >= high) return null
  return [low, high] as const
}

function writeRange(low: number | undefined, high: number | undefined): string {
  return low === undefined && high === undefined ? 'any' : `${low ?? ''}-${high ?? ''}`
}

/** The filter a query asks for. A part that is missing or bad is that part of the default. */
export function readFilter(query: string): TerrainFilter {
  const params = new URLSearchParams(query)
  const aspects = params.get('aspect')?.split(',') ?? []
  const known = aspects.every((a) => (ASPECTS as readonly string[]).includes(a))
  const slope = readRange(params.get('slope'), 'slopeMin', 'slopeMax')
  const elevation = readRange(params.get('elevation'), 'elevationMin', 'elevationMax')
  const [slopeMin, slopeMax] = slope ?? [
    DEFAULT_TERRAIN_FILTER.slopeMin,
    DEFAULT_TERRAIN_FILTER.slopeMax,
  ]
  const [elevationMin, elevationMax] = elevation ?? []
  const filter: TerrainFilter = {
    sectors: known ? ASPECTS.filter((a) => aspects.includes(a)) : [],
  }
  if (slopeMin !== undefined) filter.slopeMin = slopeMin
  if (slopeMax !== undefined) filter.slopeMax = slopeMax
  if (elevationMin !== undefined) filter.elevationMin = elevationMin
  if (elevationMax !== undefined) filter.elevationMax = elevationMax
  return filter
}

export function filterQuery(filter: TerrainFilter): string {
  const { sectors, slopeMin, slopeMax, elevationMin, elevationMax } = filter
  const parts = [`slope=${writeRange(slopeMin, slopeMax)}`]
  if (sectors.length > 0) parts.push(`aspect=${sectors.join(',')}`)
  if (elevationMin !== undefined || elevationMax !== undefined) {
    parts.push(`elevation=${writeRange(elevationMin, elevationMax)}`)
  }
  return parts.join('&')
}

/** The view a query names, Relief for one that does not exist, null when it names none. */
export function readView(query: string): MapViewId | null {
  const named = new URLSearchParams(query).get(VIEW)
  if (named === null) return null
  return mapViews.find((view) => view.id === named)?.id ?? 'relief'
}

/** The address `href` as it reads with this view. Nothing else of it changes. */
export function viewAddress(
  href: string,
  view: MapViewId,
  filter: TerrainFilter,
  point: LinkedPoint | null = null,
): string {
  const url = new URL(href)
  const others = url.search
    .slice(1)
    .split('&')
    .filter((part) => part !== '' && !OURS.some((key) => new URLSearchParams(part).has(key)))
  const ours = [`${VIEW}=${view}`]
  if (view === 'filter') ours.push(filterQuery(filter))
  if (point) ours.push(`${POINT}=${written(point).join(',')}`)
  return `${url.origin}${url.pathname}?${[...ours, ...others].join('&')}${url.hash}`
}

/** The address to give to someone else: the view, the point and the hash, nothing not ours. */
export function shareLink(
  href: string,
  view: MapViewId,
  filter: TerrainFilter,
  point: LinkedPoint | null = null,
): string {
  const url = new URL(href)
  url.search = ''
  return viewAddress(url.href, view, filter, point)
}
