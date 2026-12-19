import {
  classify,
  countryName,
  type Extent,
  type Fetcher,
  type SearchResult,
  SearchUnavailableError,
  type SearchView,
} from './types'

/** Europe as [west, south, east, north]: the only area the search looks in. */
export const EUROPE_BBOX = [-25, 34, 45, 72] as const

const PHOTON_URL = 'https://photon.komoot.io/api'
const FETCH = 10
const KEEP = 6
export const PHOTON_TIMEOUT_MS = 8000
/** The longest `Retry-After` honoured, in seconds: a larger one must not block search all session. */
export const MAX_RETRY_AFTER_S = 60

const round1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(/^-0\.0$/, '0.0')

/**
 * The Photon request for a text and a view. The text, the view centre rounded to 0.1° and the zoom
 * rounded to a whole number are all that leaves the browser (FR-018). No `lang`: names come as they
 * are in OSM.
 */
export function photonUrl(query: string, view: SearchView): string {
  const url = new URL(PHOTON_URL)
  url.searchParams.set('q', query.trim())
  url.searchParams.set('bbox', EUROPE_BBOX.join(','))
  url.searchParams.set('lat', round1(view.lat))
  url.searchParams.set('lon', round1(view.lng))
  url.searchParams.set('zoom', String(Math.min(18, Math.max(0, Math.round(view.zoom)))))
  url.searchParams.set('limit', String(FETCH))
  return url.toString()
}

interface Feature {
  properties?: Record<string, unknown>
  geometry?: { coordinates?: unknown }
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

function toExtent(raw: unknown): Extent | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined
  const [west, north, east, south] = raw.map(num)
  if (west === undefined || north === undefined || east === undefined || south === undefined) {
    return undefined
  }
  return [west, south, east, north]
}

/**
 * Photon's answer as a short list: named places only, mountain places and towns before villages,
 * and those before streets and shops, each group in Photon's own order (which already favours the
 * view). Up to 6 are kept.
 */
export function parsePhoton(json: unknown): SearchResult[] {
  const features = (json as { features?: unknown } | null)?.features
  if (!Array.isArray(features)) return []
  const ranked: { result: SearchResult; tier: number }[] = []
  for (const feature of features as Feature[]) {
    const p = feature.properties ?? {}
    const name = str(p.name)
    const c = feature.geometry?.coordinates
    const lng = Array.isArray(c) ? num(c[0]) : undefined
    const lat = Array.isArray(c) ? num(c[1]) : undefined
    if (!name || lng === undefined || lat === undefined) continue
    const { type, tier } = classify(str(p.osm_key) ?? '', str(p.osm_value) ?? '')
    const context = str(p.city) ?? str(p.county)
    const extent = toExtent(p.extent)
    ranked.push({
      tier,
      result: {
        id: `${str(p.osm_type) ?? '?'}${num(p.osm_id) ?? ranked.length}`,
        name,
        type,
        country: countryName(str(p.countrycode)),
        ...(context && context !== name && (type === 'Village' || type === 'Place')
          ? { context }
          : {}),
        point: [lng, lat],
        ...(extent ? { extent } : {}),
      },
    })
  }
  // Array.prototype.sort is stable: equal tiers keep Photon's order.
  ranked.sort((a, b) => a.tier - b.tier)
  return ranked.slice(0, KEEP).map(({ result }) => result)
}

/**
 * Asks Photon. Throws `SearchUnavailableError` for a network failure, a timeout or any answer that
 * is not 2xx (429 included), and rethrows an abort so the caller can ignore a stale request.
 */
export async function searchPhoton(
  query: string,
  view: SearchView,
  signal: AbortSignal,
  fetcher: Fetcher = (input, init) => fetch(input, init),
): Promise<SearchResult[]> {
  const url = photonUrl(query, view)
  let response: Response
  try {
    response = await fetcher(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(PHOTON_TIMEOUT_MS)]),
      credentials: 'omit',
      referrerPolicy: 'origin',
    })
  } catch (err) {
    if (signal.aborted) throw err
    throw new SearchUnavailableError(
      `Photon request failed: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (!response.ok) {
    const wait = Number(response.headers.get('retry-after'))
    throw new SearchUnavailableError(
      `Photon answered ${response.status} for ${url}`,
      Number.isFinite(wait) && wait > 0 ? Math.min(wait, MAX_RETRY_AFTER_S) : undefined,
    )
  }
  try {
    return parsePhoton(await response.json())
  } catch (err) {
    if (signal.aborted) throw err
    throw new SearchUnavailableError(
      `Photon sent a body that is not JSON: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}
