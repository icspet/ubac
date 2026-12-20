/** Each committed fixture archive stays under this many bytes (T007). */
export const FIXTURE_MAX_BYTES = 500_000

/** Names of the committed archives in `apps/web/e2e/fixtures/basemap/`. */
export const FIXTURE_FILES = {
  basemap: 'basemap.pmtiles',
  muntanya: 'ubac-muntanya-pyrenees.pmtiles',
} as const

/** Peaks the e2e looks at (SC-004). Positions are the summits, rounded to 4 decimals. */
export const PEAKS = {
  aneto: { name: 'Aneto', lat: 42.6314, lon: 0.6564 },
  picaDEstats: { name: "Pica d'Estats", lat: 42.6667, lon: 1.3981 },
  dufourspitze: { name: 'Dufourspitze', lat: 45.9369, lon: 7.8669 },
} as const

/**
 * A chairlift of the Cerler ski area: the fixture holds the tiles of this point at z13 and z14,
 * where the passes, lifts and pistes of the mountain archive begin (T010, T011).
 */
export const RESORT = { name: 'Cerler', lat: 42.5742, lon: 0.5451 } as const

export type PeakName = keyof typeof PEAKS

export interface TileId {
  z: number
  x: number
  y: number
}

const LAT_LIMIT = 85.0511287798066

export function tileOf(lat: number, lon: number, z: number): TileId {
  const n = 2 ** z
  const x = Math.floor(((lon + 180) / 360) * n)
  const rad = (Math.min(LAT_LIMIT, Math.max(-LAT_LIMIT, lat)) * Math.PI) / 180
  const y = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)
  return { z, x: Math.min(n - 1, x), y: Math.min(n - 1, y) }
}

export function tileBboxOf({ z, x, y }: TileId) {
  const lon = (i: number) => (i / 2 ** z) * 360 - 180
  const lat = (j: number) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / 2 ** z))) * 180) / Math.PI
  return { west: lon(x), east: lon(x + 1), north: lat(y), south: lat(y + 1) }
}

/** Furthest ring of neighbours worth offering at each zoom. */
const RINGS: ReadonlyArray<readonly [zoom: number, rings: number]> = [
  [10, 4],
  [12, 3],
  [11, 2],
]

/** The `dx`, `dy` offsets of a ring around a tile, nearest first and in a fixed order. */
function ringOffsets(ring: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let dy = -ring; dy <= ring; dy++)
    for (let dx = -ring; dx <= ring; dx++)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) out.push([dx, dy])
  return out.sort(
    (a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2) || a[1] - b[1] || a[0] - b[0],
  )
}

/**
 * The tiles to try, most wanted first: the parents of the peak tiles down to z0, then the tile
 * of each peak at z10, z12 and z11, then the rings of neighbours around them, nearest first. A
 * greedy pass (`selectTiles`) keeps as many as the size limit allows. With `parents: 'last'` the
 * parents come after the rings: the basemap's low zooms are heavy (125 KB at z2) and the peak
 * tiles must not lose their place to them. With `resort`, the tiles of the ski resort at z13 and
 * z14 and the ring around them come before the rings of the peaks.
 */
export function wantedTiles(
  peaks: readonly PeakName[],
  options: { parents?: 'first' | 'last'; resort?: boolean } = {},
): TileId[] {
  const out: TileId[] = []
  const seen = new Set<string>()
  const add = (t: TileId) => {
    const n = 2 ** t.z
    if (t.x < 0 || t.y < 0 || t.x >= n || t.y >= n) return
    const key = `${t.z}/${t.x}/${t.y}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(t)
  }
  const at = (name: PeakName, z: number) => tileOf(PEAKS[name].lat, PEAKS[name].lon, z)
  const addParents = () => {
    for (let z = 0; z < 10; z++) for (const name of peaks) add(at(name, z))
  }
  if (options.parents !== 'last') addParents()
  for (const z of [10, 12, 11]) for (const name of peaks) add(at(name, z))
  if (options.resort) {
    for (const z of [13, 14]) add(tileOf(RESORT.lat, RESORT.lon, z))
    for (const z of [13, 14]) {
      const c = tileOf(RESORT.lat, RESORT.lon, z)
      for (const [dx, dy] of ringOffsets(1)) add({ z, x: c.x + dx, y: c.y + dy })
    }
  }
  const maxRing = Math.max(...RINGS.map(([, r]) => r))
  for (let ring = 1; ring <= maxRing; ring++) {
    for (const [z, rings] of RINGS) {
      if (ring > rings) continue
      for (const name of peaks) {
        const c = at(name, z)
        for (const [dx, dy] of ringOffsets(ring)) add({ z, x: c.x + dx, y: c.y + dy })
      }
    }
  }
  if (options.parents === 'last') addParents()
  return out
}

/**
 * Keeps the tiles, in order, while their sizes fit the budget. A tile that does not fit is
 * skipped and the next one is tried; a tile of size 0 (not in the source) costs nothing.
 */
export function selectTiles<T extends TileId>(
  candidates: readonly T[],
  sizeOf: (tile: T) => number,
  budget: number,
): T[] {
  const chosen: T[] = []
  let used = 0
  for (const tile of candidates) {
    const size = sizeOf(tile)
    if (used + size > budget) continue
    used += size
    chosen.push(tile)
  }
  return chosen
}

export function checkFixtureSize(bytes: Uint8Array, name: string, maxBytes = FIXTURE_MAX_BYTES) {
  if (bytes.length > maxBytes)
    throw new Error(`${name} is ${bytes.length} bytes, over the limit of ${maxBytes}`)
}
