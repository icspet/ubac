/**
 * Source and resolution of the elevation data under a point (T016).
 *
 * Mapterhorn publishes `coverage.pmtiles`: vector tiles (layer `coverage`, one polygon feature
 * per source with a `source` id) up to z14, and `attribution.json` with the name, resolution,
 * producer and licence of each source. Where polygons overlap, the finest source is the one
 * Mapterhorn builds its terrain from (its aggregation sorts source items by native zoom,
 * finest first), so the finest resolution wins here too.
 *
 * Nothing in here may block the slope layer: every failure reads as "unknown" with a reason.
 */

export const COVERAGE_URL = 'https://download.mapterhorn.com/coverage.pmtiles'
export const ATTRIBUTION_URL = 'https://download.mapterhorn.com/attribution.json'

/** The finest zoom of the coverage archive. Polygons are exact enough there for one point. */
export const COVERAGE_ZOOM = 14

/**
 * Data coarser than this, in metres, cannot show a short steep face on the 7 m cells the slope
 * is computed on (z13 at 42 N), so the legend warns that such faces can read flatter.
 */
export const COARSE_RESOLUTION_M = 7

export const isCoarse = (resolutionM: number) => resolutionM > COARSE_RESOLUTION_M

export interface SourceInfo {
  source: string
  name: string
  producer: string
  license: string
  website?: string
  /** Metres per cell. */
  resolution: number
}

export type ViewSource = ({ status: 'known' } & SourceInfo) | { status: 'unknown'; reason: string }

export interface CoverageTile {
  extent: number
  features: { source: string; rings: [number, number][][] }[]
}

const CAUSE = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** Tile `x`, `y` at `zoom` under a point, and where the point falls inside it (0 to 1). */
export function tilePosition(lng: number, lat: number, zoom: number) {
  const n = 2 ** zoom
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat))
  const fx = ((wrapped + 180) / 360) * n
  const fy = ((1 - Math.asinh(Math.tan((clamped * Math.PI) / 180)) / Math.PI) / 2) * n
  const x = Math.min(n - 1, Math.floor(fx))
  const y = Math.min(n - 1, Math.floor(fy))
  return { x, y, fx: fx - x, fy: fy - y }
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Protobuf reader, enough for a vector tile. */
class Reader {
  pos: number
  constructor(
    readonly buf: Uint8Array,
    start: number,
    readonly end: number,
  ) {
    this.pos = start
  }
  varint(): number {
    let result = 0
    let scale = 1
    for (;;) {
      if (this.pos >= this.end) throw new Error('truncated varint')
      const b = this.buf[this.pos++] as number
      result += (b & 127) * scale
      if (b < 128) return result
      scale *= 128
    }
  }
  /** Start of a length-delimited field's body, moving past it. */
  bytes(): [number, number] {
    const len = this.varint()
    const start = this.pos
    this.pos += len
    if (this.pos > this.end) throw new Error('truncated field')
    return [start, start + len]
  }
  /** Calls `fn(fieldNumber, wireType)` for each field; `fn` must read the value. */
  each(fn: (field: number, wire: number) => void) {
    while (this.pos < this.end) {
      const key = this.varint()
      fn(Math.floor(key / 8), key & 7)
    }
  }
  skip(wire: number) {
    if (wire === 0) this.varint()
    else if (wire === 2) this.bytes()
    else if (wire === 1) this.pos += 8
    else if (wire === 5) this.pos += 4
    else throw new Error(`unsupported wire type ${wire}`)
  }
}

const unzig = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2)

function readRings(buf: Uint8Array, start: number, end: number): [number, number][][] {
  const r = new Reader(buf, start, end)
  const rings: [number, number][][] = []
  let ring: [number, number][] = []
  let x = 0
  let y = 0
  while (r.pos < end) {
    const command = r.varint()
    const id = command % 8
    const count = Math.floor(command / 8)
    if (id === 7) {
      if (ring.length) rings.push(ring)
      ring = []
      continue
    }
    if (id !== 1 && id !== 2) throw new Error(`unknown geometry command ${id}`)
    for (let i = 0; i < count; i++) {
      x += unzig(r.varint())
      y += unzig(r.varint())
      if (id === 1 && ring.length) {
        rings.push(ring)
        ring = []
      }
      ring.push([x, y])
    }
  }
  if (ring.length) rings.push(ring)
  return rings
}

/** Decodes a coverage tile, gzipped or not. Throws if the bytes are not a vector tile. */
export async function parseCoverageTile(bytes: Uint8Array): Promise<CoverageTile> {
  try {
    const buf = bytes[0] === 0x1f && bytes[1] === 0x8b ? await gunzip(bytes) : bytes
    const tile: CoverageTile = { extent: 4096, features: [] }
    const top = new Reader(buf, 0, buf.length)
    top.each((field, wire) => {
      if (field !== 3 || wire !== 2) return top.skip(wire)
      const [start, end] = top.bytes()
      const layer = new Reader(buf, start, end)
      const keys: string[] = []
      const values: string[] = []
      const features: { tags: number[]; geometry: [number, number] }[] = []
      layer.each((f, w) => {
        if (f === 5 && w === 0) tile.extent = layer.varint()
        else if (f === 3 && w === 2) {
          const [s, e] = layer.bytes()
          keys.push(new TextDecoder().decode(buf.subarray(s, e)))
        } else if (f === 4 && w === 2) {
          const [s, e] = layer.bytes()
          const value = new Reader(buf, s, e)
          let text = ''
          value.each((vf, vw) => {
            if (vf === 1 && vw === 2) {
              const [a, b] = value.bytes()
              text = new TextDecoder().decode(buf.subarray(a, b))
            } else value.skip(vw)
          })
          values.push(text)
        } else if (f === 2 && w === 2) {
          const [s, e] = layer.bytes()
          const feature = new Reader(buf, s, e)
          const out = { tags: [] as number[], geometry: [0, 0] as [number, number] }
          feature.each((ff, fw) => {
            if (ff === 2 && fw === 2) {
              const [a, b] = feature.bytes()
              const tags = new Reader(buf, a, b)
              while (tags.pos < b) out.tags.push(tags.varint())
            } else if (ff === 4 && fw === 2) out.geometry = feature.bytes()
            else feature.skip(fw)
          })
          features.push(out)
        } else layer.skip(w)
      })
      const sourceKey = keys.indexOf('source')
      for (const f of features) {
        for (let i = 0; i + 1 < f.tags.length; i += 2) {
          if (f.tags[i] !== sourceKey) continue
          const source = values[f.tags[i + 1] as number]
          if (source === undefined) throw new Error('feature points at a missing value')
          tile.features.push({ source, rings: readRings(buf, f.geometry[0], f.geometry[1]) })
        }
      }
    })
    return tile
  } catch (err) {
    throw new Error(`Cannot read the coverage tile: ${CAUSE(err)}`)
  }
}

/** Even-odd test over all rings of a polygon, so a hole is left out whatever its winding. */
function inside(rings: [number, number][][], px: number, py: number): boolean {
  let odd = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as [number, number]
      const [xj, yj] = ring[j] as [number, number]
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) odd = !odd
    }
  }
  return odd
}

/** Ids of the sources whose polygons hold the point `(fx, fy)` of the tile (each 0 to 1). */
export function sourcesAt(tile: CoverageTile, fx: number, fy: number): string[] {
  const px = fx * tile.extent
  const py = fy * tile.extent
  const found = new Set<string>()
  for (const f of tile.features) if (inside(f.rings, px, py)) found.add(f.source)
  return [...found]
}

/**
 * The usable entries of `attribution.json`. It comes from a third party, so an entry is kept only
 * with string `source`, `name`, `producer` and `license` and a finite `resolution` above 0. The
 * others are dropped, which reads as "not in attribution.json": unknown, and the coarse-data
 * warning stays (constitution I).
 */
export function parseAttribution(list: unknown): SourceInfo[] {
  if (!Array.isArray(list)) throw new Error('attribution.json is not a list')
  const out: SourceInfo[] = []
  for (const e of list as Record<string, unknown>[]) {
    if (e === null || typeof e !== 'object') continue
    const { source, name, producer, license, website, resolution } = e
    if (
      typeof source !== 'string' ||
      typeof name !== 'string' ||
      typeof producer !== 'string' ||
      typeof license !== 'string' ||
      typeof resolution !== 'number' ||
      !Number.isFinite(resolution) ||
      resolution <= 0
    )
      continue
    out.push({
      source,
      name,
      producer,
      license,
      resolution,
      ...(typeof website === 'string' ? { website } : {}),
    })
  }
  return out
}

export interface ViewSourceDeps {
  /** Raw bytes of a coverage tile, or `undefined` when the archive has none there. */
  getTile: (
    z: number,
    x: number,
    y: number,
    signal?: AbortSignal,
  ) => Promise<Uint8Array | undefined>
  /** The parsed `attribution.json`. Called once per session, again after a failure. */
  loadAttribution: (signal?: AbortSignal) => Promise<unknown>
}

/**
 * Reader of the finest source under a point. It never rejects for a data or network problem
 * (that is `unknown`, with the reason), only when `signal` aborts.
 */
export function createViewSourceReader(deps: ViewSourceDeps) {
  let attribution: Promise<Map<string, SourceInfo>> | undefined

  const catalogue = (signal?: AbortSignal) => {
    if (!attribution) {
      const pending = deps
        .loadAttribution()
        .then((list) => new Map(parseAttribution(list).map((s) => [s.source, s])))
      attribution = pending
      // A failed download is dropped so the next read asks again, unless a newer one replaced it.
      pending.catch(() => {
        if (attribution === pending) attribution = undefined
      })
    }
    return signal ? raceAbort(attribution, signal) : attribution
  }

  return async function readViewSource(
    lng: number,
    lat: number,
    signal?: AbortSignal,
  ): Promise<ViewSource> {
    signal?.throwIfAborted()
    try {
      const { x, y, fx, fy } = tilePosition(lng, lat, COVERAGE_ZOOM)
      const [bytes, sources] = await Promise.all([
        deps.getTile(COVERAGE_ZOOM, x, y, signal),
        catalogue(signal),
      ])
      signal?.throwIfAborted()
      if (!bytes)
        return { status: 'unknown', reason: `No coverage tile at ${COVERAGE_ZOOM}/${x}/${y}` }
      const ids = sourcesAt(await parseCoverageTile(bytes), fx, fy)
      if (ids.length === 0) {
        return { status: 'unknown', reason: `No source covers ${COVERAGE_ZOOM}/${x}/${y}` }
      }
      const infos: SourceInfo[] = []
      for (const id of ids) {
        const info = sources.get(id)
        // A source we cannot describe might be the finest one, so name none (constitution I).
        if (!info) return { status: 'unknown', reason: `Source ${id} is not in attribution.json` }
        infos.push(info)
      }
      const finest = infos.reduce((a, b) => (b.resolution < a.resolution ? b : a))
      return { status: 'known', ...finest }
    } catch (err) {
      signal?.throwIfAborted()
      return { status: 'unknown', reason: CAUSE(err) }
    }
  }
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

const escapeHtml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/**
 * The credit of one source for the map attribution: name (linked when the website is https),
 * producer and licence. The text comes from a third party, so it is escaped.
 */
export function creditHtml(source: SourceInfo): string {
  const name = escapeHtml(source.name)
  const linked =
    source.website?.startsWith('https://') === true
      ? `<a href="${escapeHtml(source.website)}" target="_blank" rel="noopener">${name}</a>`
      : name
  return `${linked}: ${escapeHtml(source.producer)}, ${escapeHtml(source.license)}`
}

const FETCH_TIMEOUT_MS = 15_000

/** The Mapterhorn reader the app uses: one PMTiles instance and one attribution download per page. */
export function createMapterhornViewSource(
  open: (url: string) => {
    getZxy: (
      z: number,
      x: number,
      y: number,
      signal?: AbortSignal,
    ) => Promise<{ data: ArrayBuffer } | undefined>
  },
) {
  // PMTiles keeps a failed header for good, so a failed read drops the instance and the next
  // read opens a fresh one, unless a newer one has already replaced it.
  let archive: ReturnType<typeof open> | undefined
  return createViewSourceReader({
    getTile: async (z, x, y, signal) => {
      const current = archive ?? open(COVERAGE_URL)
      archive = current
      try {
        const tile = await current.getZxy(z, x, y, signal)
        return tile ? new Uint8Array(tile.data) : undefined
      } catch (err) {
        if (archive === current) archive = undefined
        throw err
      }
    },
    loadAttribution: async () => {
      const response = await fetch(ATTRIBUTION_URL, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (!response.ok) throw new Error(`Cannot load ${ATTRIBUTION_URL}: HTTP ${response.status}`)
      const list: unknown = await response.json()
      if (!Array.isArray(list)) throw new Error(`${ATTRIBUTION_URL} is not a list`)
      return list
    },
  })
}
