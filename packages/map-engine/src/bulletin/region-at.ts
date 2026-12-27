/**
 * The warning region of a point, read from the one tile of `eaws-regions` that holds it, so that
 * neither the avalanche view nor the whole archive is needed (spec 014). Only the little of the
 * vector tile format that this takes: https://github.com/mapbox/vector-tile-spec/tree/master/2.1
 */
import { EtagMismatch, PMTiles } from 'pmtiles'

const LAYER = 'micro-regions'
/**
 * A point this near a region, in metres, is also read as in it: the shapes are simplified, and in
 * doubt both bulletins show. Well inside the buffer the tiles are cut with.
 */
export const BORDER_MARGIN_M = 100
const EARTH_CIRCUMFERENCE_M = 40_075_017

/** Wire types 0 and 2 are a number and bytes; the others are skipped. */
function* fields(bytes: Uint8Array): Generator<[number, number | Uint8Array]> {
  let at = 0
  const varint = () => {
    let value = 0
    let scale = 1
    for (;;) {
      const byte = bytes[at++]
      if (byte === undefined) throw new Error('Cannot read the region tile: it is cut short')
      value += (byte & 127) * scale
      if (byte < 128) return value
      scale *= 128
    }
  }
  while (at < bytes.length) {
    const tag = varint()
    const wire = tag & 7
    if (wire === 0) yield [tag >>> 3, varint()]
    else if (wire === 2) {
      const length = varint()
      if (at + length > bytes.length)
        throw new Error('Cannot read the region tile: it is cut short')
      yield [tag >>> 3, bytes.subarray(at, at + length)]
      at += length
    } else if (wire === 1 || wire === 5) at += wire === 1 ? 8 : 4
    else throw new Error(`Cannot read the region tile: wire type ${wire}`)
  }
}

const bytesOf = (message: Uint8Array, number: number) =>
  [...fields(message)].flatMap(([n, value]) =>
    n === number && value instanceof Uint8Array ? [value] : [],
  )

const utf8 = new TextDecoder()

function packed(bytes: Uint8Array): number[] {
  const out: number[] = []
  let value = 0
  let scale = 1
  for (const byte of bytes) {
    value += (byte & 127) * scale
    if (byte < 128) {
      out.push(value)
      value = 0
      scale = 1
    } else scale *= 128
  }
  return out
}

type Point = [number, number]

function rings(geometry: number[]): Point[][] {
  const out: Point[][] = []
  let [x, y] = [0, 0]
  let i = 0
  while (i < geometry.length) {
    const command = geometry[i++] as number
    const id = command & 7
    // ClosePath takes no point: every ring is closed where it is used.
    if (id === 7) continue
    for (let n = command >>> 3; n > 0; n--) {
      const [dx, dy] = [geometry[i++] as number, geometry[i++] as number]
      x += (dx >>> 1) ^ -(dx & 1)
      y += (dy >>> 1) ^ -(dy & 1)
      if (id === 1) out.push([[x, y]])
      else out.at(-1)?.push([x, y])
    }
  }
  return out
}

/** Even-odd over every ring, so that holes and several parts need no telling apart. */
function touches(shape: Point[][], [px, py]: Point, margin: number): boolean {
  let inside = false
  for (const ring of shape) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i] as Point
      const [bx, by] = ring[(i + 1) % ring.length] as Point
      if (ay > py !== by > py && px < ax + ((py - ay) / (by - ay)) * (bx - ax)) inside = !inside
      const [dx, dy] = [bx - ax, by - ay]
      const t = Math.max(
        0,
        Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)),
      )
      if (Math.hypot(px - ax - t * dx, py - ay - t * dy) <= margin) return true
    }
  }
  return inside
}

/**
 * The regions in force on `day` that hold the point or come within `margin` of it. `at` and
 * `margin` are fractions of the tile.
 */
export function regionsInTile(
  tile: Uint8Array,
  at: { x: number; y: number },
  margin: number,
  day: string,
): string[] {
  return regionsInTileAt(tile, [{ ...at, margin }], day)[0] ?? []
}

/** The same for several points of the tile, decoded once. */
function regionsInTileAt(
  tile: Uint8Array,
  points: readonly { x: number; y: number; margin: number }[],
  day: string,
): string[][] {
  const found = points.map(() => new Set<string>())
  for (const layer of bytesOf(tile, 3)) {
    if (utf8.decode(bytesOf(layer, 1)[0]) !== LAYER) continue
    const keys = bytesOf(layer, 3).map((key) => utf8.decode(key))
    const values = bytesOf(layer, 4).map((value) => {
      const text = bytesOf(value, 1)[0]
      return text && utf8.decode(text)
    })
    const extent = [...fields(layer)].find(([n]) => n === 5)?.[1]
    const size = typeof extent === 'number' ? extent : 4096
    for (const feature of bytesOf(layer, 2)) {
      const tags = bytesOf(feature, 2).flatMap(packed)
      const properties: Record<string, string | undefined> = {}
      for (let i = 0; i < tags.length; i += 2) {
        properties[keys[tags[i] as number] as string] = values[tags[i + 1] as number]
      }
      const { id, start_date: from, end_date: to } = properties
      // Shapes carry their own dates, as the map layers filter them.
      if (!id || (from && from > day) || (to && to <= day)) continue
      const shape = rings(bytesOf(feature, 4).flatMap(packed))
      points.forEach(({ x, y, margin }, i) => {
        if (touches(shape, [x * size, y * size], margin * size)) found[i]?.add(id)
      })
    }
  }
  return found.map((ids) => [...ids])
}

export type RegionArchive = Pick<PMTiles, 'getHeader' | 'getZxy'>

/**
 * The shapes read by ranges with `request`, which decides what the request says about the user.
 * PMTiles keeps a failed header for good: after a failure a new one is opened.
 */
export function openRegions(
  url: string,
  request: (url: string, signal: AbortSignal, init: RequestInit) => Promise<Response>,
): RegionArchive {
  return new PMTiles({
    getKey: () => url,
    getBytes: async (offset, length, signal, expected) => {
      const response = await request(url, signal ?? new AbortController().signal, {
        headers: { range: `bytes=${offset}-${offset + length - 1}` },
      })
      // Anything but a range would be the whole file, several megabytes of it.
      if (response.status !== 206) throw new Error(`Cannot read ${url}: HTTP ${response.status}`)
      const etag = response.headers.get('etag') ?? undefined
      // A new season's file under the cached index: PMTiles reads the header again.
      if (expected && etag && etag !== expected) throw new EtagMismatch(url)
      return { data: await response.arrayBuffer(), ...(etag ? { etag } : {}) }
    },
  })
}

/** The region ids of a point, from the deepest tile that holds it. Empty outside every region. */
export async function regionsAt(
  archive: RegionArchive,
  lng: number,
  lat: number,
  day: string,
  signal?: AbortSignal,
): Promise<string[]> {
  return (await regionsAlong(archive, [[lng, lat]], day, signal))[0] ?? []
}

/** The region ids of each point, reading each tile once. */
export async function regionsAlong(
  archive: RegionArchive,
  points: readonly (readonly [lng: number, lat: number])[],
  day: string,
  signal?: AbortSignal,
): Promise<string[][]> {
  const { maxZoom } = await archive.getHeader()
  const n = 2 ** maxZoom
  const tiles = new Map<string, { i: number; x: number; y: number; margin: number }[]>()
  points.forEach(([lng, lat], i) => {
    const sine = Math.sin((lat * Math.PI) / 180)
    const x = ((lng + 180) / 360) * n
    const y = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * n
    const [tx, ty] = [Math.floor(x), Math.floor(y)]
    const tileMetres = (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / n
    const at = { i, x: x - tx, y: y - ty, margin: BORDER_MARGIN_M / tileMetres }
    const key = `${tx}/${ty}`
    const list = tiles.get(key)
    if (list) list.push(at)
    else tiles.set(key, [at])
  })
  const out: string[][] = points.map(() => [])
  for (const [key, inTile] of tiles) {
    const [tx, ty] = key.split('/').map(Number) as [number, number]
    const tile = await archive.getZxy(maxZoom, tx, ty, signal)
    if (!tile) continue
    regionsInTileAt(new Uint8Array(tile.data), inTile, day).forEach((ids, k) => {
      out[inTile[k]?.i as number] = ids
    })
  }
  return out
}
