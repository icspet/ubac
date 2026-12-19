import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'

/**
 * Minimal PMTiles v3 writer for the class tiles. Layout, in order: 127-byte header, root
 * directory, metadata JSON, leaf directories, tile data. Directories and metadata are gzipped
 * (header `internalCompression` = 2, which the `pmtiles` reader decodes); tile bytes are stored
 * as given (`tileCompression` = 1), as the PNGs already hold deflated data.
 *
 * Output depends only on the input: no dates, tiles are written in Hilbert id order, and the
 * gzip header is normalised. Identical tile bytes are stored once; neighbouring ids with
 * identical bytes share one run-length entry.
 */

export interface PmtilesTile {
  z: number
  x: number
  y: number
  data: Uint8Array
}

export interface PmtilesOptions {
  /** Written as JSON in the metadata section. */
  metadata?: Record<string, unknown>
  /** Degrees. Default: the union of the tiles. */
  bounds?: { west: number; south: number; east: number; north: number }
  /** Default: the middle of the bounds at the minimum zoom. */
  center?: { lon: number; lat: number; zoom: number }
  /** What the tiles are. Default `png`, the class tiles. */
  tileType?: 'png' | 'mvt'
  /** How the given tile bytes are compressed. Default `none`. */
  tileCompression?: 'none' | 'gzip'
  /** Key that groups tiles with equal bytes. Default: sha-256. Tests pass a weak one to force a collision. */
  hash?: (data: Uint8Array) => string
}

interface Entry {
  tileId: number
  offset: number
  length: number
  runLength: number
}

const HEADER_BYTES = 127
/** A reader fetches the first 16384 bytes and expects the root directory inside them. */
const ROOT_LIMIT = 16_384 - HEADER_BYTES
const MAX_ZOOM = 26
const COMPRESSION_NONE = 1
const COMPRESSION_GZIP = 2
const TILE_TYPE_MVT = 1
const TILE_TYPE_PNG = 2
const FIRST_LEAF_SIZE = 4096
const LAT_LIMIT = 85.0511287798066

/** Hilbert tile id: the tiles of lower zooms come first, then the Hilbert curve inside a zoom. */
export function tileIdOf(z: number, x: number, y: number): number {
  if (!Number.isInteger(z) || z < 0 || z > MAX_ZOOM) throw new Error(`Zoom ${z} is outside 0 to 26`)
  const n = 2 ** z
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n)
    throw new Error(`Tile ${z}/${x}/${y} is outside its zoom level`)
  let id = (n * n - 1) / 3
  let tx = x
  let ty = y
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = tx & s ? 1 : 0
    const ry = ty & s ? 1 : 0
    id += ((3 * rx) ^ ry) * s * s
    if (ry === 0) {
      if (rx === 1) {
        tx = s - 1 - tx
        ty = s - 1 - ty
      }
      ;[tx, ty] = [ty, tx]
    }
  }
  return id
}

function varint(out: number[], value: number): void {
  let v = value
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80)
    v = Math.floor(v / 0x80)
  }
  out.push(v)
}

/** Gzip with the modification time at 0 (zlib's default) and the OS byte fixed, so the bytes do not depend on the machine. */
function gzip(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(gzipSync(data, { level: 9 }))
  out.fill(0, 4, 8)
  out[9] = 255
  return out
}

function serialiseDirectory(entries: Entry[]): Uint8Array {
  const out: number[] = []
  varint(out, entries.length)
  let last = 0
  for (const e of entries) {
    varint(out, e.tileId - last)
    last = e.tileId
  }
  for (const e of entries) varint(out, e.runLength)
  for (const e of entries) varint(out, e.length)
  entries.forEach((e, i) => {
    const prev = entries[i - 1]
    varint(out, prev && e.offset === prev.offset + prev.length ? 0 : e.offset + 1)
  })
  return gzip(Uint8Array.from(out))
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180
const latOf = (y: number, z: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

/** Root directory and leaves. The root lists the entries itself when they fit, else leaf pointers. */
function buildDirectories(entries: Entry[]): { root: Uint8Array; leaves: Uint8Array } {
  const whole = serialiseDirectory(entries)
  if (whole.length <= ROOT_LIMIT) return { root: whole, leaves: new Uint8Array(0) }
  for (let size = FIRST_LEAF_SIZE; ; size *= 2) {
    const leaves: Uint8Array[] = []
    const pointers: Entry[] = []
    let offset = 0
    for (let i = 0; i < entries.length; i += size) {
      const leaf = serialiseDirectory(entries.slice(i, i + size))
      pointers.push({
        tileId: (entries[i] as Entry).tileId,
        offset,
        length: leaf.length,
        runLength: 0,
      })
      leaves.push(leaf)
      offset += leaf.length
    }
    const root = serialiseDirectory(pointers)
    if (root.length <= ROOT_LIMIT) return { root, leaves: concat(leaves) }
    if (pointers.length === 1) throw new Error('Root directory does not fit in 16 KB')
  }
}

/** Same bytes in, same bytes out: the gzip a tile is stored with, as the directories get it. */
export const gzipTile = gzip

export function writePmtiles(
  tiles: Iterable<PmtilesTile>,
  options: PmtilesOptions = {},
): Uint8Array {
  const list = [...tiles].map((t) => {
    if (t.data.length === 0) throw new Error(`Tile ${t.z}/${t.x}/${t.y} is empty`)
    return { tile: t, id: tileIdOf(t.z, t.x, t.y) }
  })
  if (list.length === 0) throw new Error('Cannot write an archive with no tiles')
  list.sort((a, b) => a.id - b.id)

  const entries: Entry[] = []
  const stored = new Map<string, { offset: number; length: number; data: Uint8Array }>()
  const hashOf = options.hash ?? ((d: Uint8Array) => createHash('sha256').update(d).digest('hex'))
  const data: Uint8Array[] = []
  let dataLength = 0
  let minZoom = MAX_ZOOM
  let maxZoom = 0
  let west = 180
  let east = -180
  let south = LAT_LIMIT
  let north = -LAT_LIMIT
  let previousId = -1
  for (const { tile, id } of list) {
    if (id === previousId) throw new Error(`Tile ${tile.z}/${tile.x}/${tile.y} is given twice`)
    previousId = id
    minZoom = Math.min(minZoom, tile.z)
    maxZoom = Math.max(maxZoom, tile.z)
    west = Math.min(west, lonOf(tile.x, tile.z))
    east = Math.max(east, lonOf(tile.x + 1, tile.z))
    north = Math.max(north, latOf(tile.y, tile.z))
    south = Math.min(south, latOf(tile.y + 1, tile.z))

    const key = hashOf(tile.data)
    let place = stored.get(key)
    if (!place) {
      place = { offset: dataLength, length: tile.data.length, data: tile.data }
      stored.set(key, place)
      data.push(tile.data)
      dataLength += tile.data.length
    } else if (
      !Buffer.from(place.data.buffer, place.data.byteOffset, place.data.length).equals(tile.data)
    )
      throw new Error(`Tile ${tile.z}/${tile.x}/${tile.y} has the same hash as other bytes`)
    const last = entries[entries.length - 1]
    if (last && last.offset === place.offset && id === last.tileId + last.runLength)
      last.runLength++
    else entries.push({ tileId: id, offset: place.offset, length: place.length, runLength: 1 })
  }

  const { root, leaves } = buildDirectories(entries)
  const metadata = gzip(new TextEncoder().encode(JSON.stringify(options.metadata ?? {})))
  const bounds = options.bounds ?? { west, south, east, north }
  const center = options.center ?? {
    lon: (bounds.west + bounds.east) / 2,
    lat: (bounds.south + bounds.north) / 2,
    zoom: minZoom,
  }

  const head = new DataView(new ArrayBuffer(HEADER_BYTES))
  new TextEncoder().encodeInto('PMTiles', new Uint8Array(head.buffer))
  head.setUint8(7, 3)
  const rootAt = HEADER_BYTES
  const metadataAt = rootAt + root.length
  const leavesAt = metadataAt + metadata.length
  const dataAt = leavesAt + leaves.length
  const u64 = [
    rootAt,
    root.length,
    metadataAt,
    metadata.length,
    leavesAt,
    leaves.length,
    dataAt,
    dataLength,
    list.length,
    entries.length,
    stored.size,
  ]
  for (const [i, v] of u64.entries()) head.setBigUint64(8 + i * 8, BigInt(v), true)
  head.setUint8(96, 1)
  head.setUint8(97, COMPRESSION_GZIP)
  head.setUint8(98, options.tileCompression === 'gzip' ? COMPRESSION_GZIP : COMPRESSION_NONE)
  head.setUint8(99, options.tileType === 'mvt' ? TILE_TYPE_MVT : TILE_TYPE_PNG)
  head.setUint8(100, minZoom)
  head.setUint8(101, maxZoom)
  const e7 = (degrees: number) => Math.round(degrees * 1e7)
  head.setInt32(102, e7(bounds.west), true)
  head.setInt32(106, e7(bounds.south), true)
  head.setInt32(110, e7(bounds.east), true)
  head.setInt32(114, e7(bounds.north), true)
  head.setUint8(118, center.zoom)
  head.setInt32(119, e7(center.lon), true)
  head.setInt32(123, e7(center.lat), true)

  return concat([new Uint8Array(head.buffer), root, metadata, leaves, ...data])
}
