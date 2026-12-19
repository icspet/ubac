import { EUROPE_BBOX } from './photon'
import {
  classify,
  countryName,
  type Extent,
  type Fetcher,
  type SearchResult,
  SearchUnavailableError,
} from './types'

/** The OSMF usage policy allows 1 request per second. */
export const NOMINATIM_MIN_INTERVAL_MS = 1100
export const NOMINATIM_TIMEOUT_MS = 8000
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'

/**
 * The fallback request. Only the text goes, and the browser adds the app's own origin as the
 * Referer, which the policy asks for. It is called on Enter, never while typing: the policy forbids
 * autocomplete.
 */
export function nominatimUrl(query: string): string {
  const [west, south, east, north] = EUROPE_BBOX
  const url = new URL(NOMINATIM_URL)
  url.searchParams.set('q', query.trim())
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('addressdetails', '1')
  url.searchParams.set('limit', '6')
  url.searchParams.set('viewbox', `${west},${north},${east},${south}`)
  url.searchParams.set('bounded', '1')
  return url.toString()
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

/** Nominatim sends numbers as strings. */
function numeric(v: unknown): number | undefined {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : Number.NaN
  return Number.isFinite(n) ? n : undefined
}

function toExtent(raw: unknown): Extent | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined
  const [south, north, west, east] = raw.map(numeric)
  if (south === undefined || north === undefined || west === undefined || east === undefined) {
    return undefined
  }
  return [west, south, east, north]
}

export function parseNominatim(json: unknown): SearchResult[] {
  if (!Array.isArray(json)) return []
  const out: SearchResult[] = []
  for (const item of json as Record<string, unknown>[]) {
    const lat = numeric(item.lat)
    const lng = numeric(item.lon)
    const name = str(item.name) ?? str(item.display_name)?.split(',')[0]?.trim()
    if (lat === undefined || lng === undefined || !name) continue
    const { type } = classify(str(item.category) ?? '', str(item.type) ?? '')
    const address = (item.address ?? {}) as Record<string, unknown>
    const extent = toExtent(item.boundingbox)
    out.push({
      id: `${str(item.osm_type) ?? '?'}${numeric(item.osm_id) ?? out.length}`,
      name,
      type,
      country: countryName(str(address.country_code)),
      point: [lng, lat],
      ...(extent && extent[0] !== extent[2] ? { extent } : {}),
    })
  }
  return out
}

export async function searchNominatim(
  query: string,
  signal: AbortSignal,
  fetcher: Fetcher = (input, init) => fetch(input, init),
): Promise<SearchResult[]> {
  const url = nominatimUrl(query)
  let response: Response
  try {
    response = await fetcher(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(NOMINATIM_TIMEOUT_MS)]),
      credentials: 'omit',
      referrerPolicy: 'origin',
    })
  } catch (err) {
    if (signal.aborted) throw err
    throw new SearchUnavailableError(
      `Nominatim request failed: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (!response.ok) {
    throw new SearchUnavailableError(`Nominatim answered ${response.status} for ${url}`)
  }
  try {
    return parseNominatim(await response.json())
  } catch (err) {
    if (signal.aborted) throw err
    throw new SearchUnavailableError(
      `Nominatim sent a body that is not JSON: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}
