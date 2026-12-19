export type ResultType =
  'Peak' | 'Ski area' | 'Village' | 'Town' | 'Hut' | 'Pass' | 'Glacier' | 'Valley' | 'Place'

/** [west, south, east, north], in degrees. */
export type Extent = [number, number, number, number]

export interface SearchResult {
  /** Stable for one OSM object, so lists can key on it. */
  id: string
  name: string
  type: ResultType
  /** Country name in English, when the service gave a country code. */
  country?: string | undefined
  /** The nearest town or district, shown for villages and places. */
  context?: string | undefined
  /** [longitude, latitude] */
  point: [number, number]
  /** The box of an area (a resort, a glacier, a valley), when the service has one. */
  extent?: Extent | undefined
}

/** How the view is described to a search service: centre and zoom, rounded by the caller's URL. */
export interface SearchView {
  lng: number
  lat: number
  zoom: number
}

/** Only the part of `fetch` the clients use, so tests can pass a stub. */
export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>

/** The service answered with an error, or could not be reached. Search is unavailable. */
export class SearchUnavailableError extends Error {
  constructor(
    message: string,
    /** Seconds the service asked us to wait, from `Retry-After`. */
    readonly retryAfter?: number,
  ) {
    super(message)
    this.name = 'SearchUnavailableError'
  }
}

const countryNames =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : undefined

/** "AD" gives "Andorra". Returns undefined for a code the runtime does not know. */
export function countryName(code: string | undefined): string | undefined {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return undefined
  try {
    const name = countryNames?.of(code.toUpperCase())
    return name && name !== code.toUpperCase() ? name : undefined
  } catch {
    return undefined
  }
}

/** How much a result type matters when two results match the text equally. Lower comes first. */
export type Tier = 0 | 1 | 2

/**
 * Maps an OSM key and value to the label of the result list and a rank tier: mountain places and
 * towns first, then smaller settlements and other named places, then streets, shops and stops.
 */
export function classify(key: string, value: string): { type: ResultType; tier: Tier } {
  switch (`${key}=${value}`) {
    case 'natural=peak':
    case 'natural=volcano':
      return { type: 'Peak', tier: 0 }
    case 'landuse=winter_sports':
    case 'leisure=ski_resort':
      return { type: 'Ski area', tier: 0 }
    case 'tourism=alpine_hut':
    case 'tourism=wilderness_hut':
      return { type: 'Hut', tier: 0 }
    case 'natural=saddle':
      return { type: 'Pass', tier: 0 }
    case 'natural=glacier':
      return { type: 'Glacier', tier: 0 }
    case 'natural=valley':
      return { type: 'Valley', tier: 0 }
    case 'place=city':
    case 'place=town':
    case 'place=municipality':
      return { type: 'Town', tier: 0 }
    case 'place=village':
    case 'place=hamlet':
      return { type: 'Village', tier: 1 }
  }
  if (key === 'mountain_pass') return { type: 'Pass', tier: 0 }
  if (key === 'place' || value === 'mountain_range') return { type: 'Place', tier: 1 }
  return { type: 'Place', tier: 2 }
}
