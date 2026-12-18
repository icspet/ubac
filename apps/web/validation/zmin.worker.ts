import {
  PMTiles,
  type RangeResponse,
  type Source,
} from '../../../packages/map-engine/node_modules/pmtiles'
import { slopeClass } from '../../../packages/map-engine/src/slope/classify'
import { tileCentreLatitude } from '../../../packages/map-engine/src/slope/core'
import { padElevation } from '../../../packages/map-engine/src/slope/pad'
import { metersPerPixel, slopeDegreesPadded } from '../../../packages/map-engine/src/slope/slope'
import { decodeTerrariumTile } from '../../../packages/map-engine/src/slope/terrarium'

/**
 * T014 prototype, not shipped. The code the page (or a worker) runs to measure what a slope
 * tile costs when it is computed from z13 DEM tiles: download, decode, Horn and the
 * max-reduce. `zminRun` is the entry point; the same bundle runs as a worker (messages) or as
 * a plain script on the main thread (CPU throttling reaches the main thread only).
 */
const ZC = 13
const SIZE = 512
const REGION_ZOOM = 6
const CONCURRENCY = 6

interface Tile {
  z: number
  x: number
  y: number
}

interface Fetched {
  url: string
  offset: number
  length: number
  bytes: number
  ms: number
}

/** An archive over HTTP range requests that records every request it makes. */
function countingSource(url: string, log: Fetched[]): Source {
  return {
    getKey: () => url,
    getBytes: async (offset, length, signal) => {
      const t0 = performance.now()
      const response = await fetch(url, {
        ...(signal ? { signal } : {}),
        // Cold on purpose: a first visit has an empty HTTP cache.
        cache: 'no-store',
        headers: { Range: `bytes=${offset}-${offset + length - 1}` },
      })
      if (response.status !== 206 && response.status !== 200) {
        throw new Error(`Bad response code: ${response.status}`)
      }
      const data = await response.arrayBuffer()
      log.push({ url, offset, length, bytes: data.byteLength, ms: performance.now() - t0 })
      return { data } satisfies RangeResponse
    },
  }
}

const regionalUrl = (t: Tile) =>
  `https://download.mapterhorn.com/${REGION_ZOOM}-${t.x >> (t.z - REGION_ZOOM)}-${t.y >> (t.z - REGION_ZOOM)}.pmtiles`

/** Child tiles at Zc of a slope tile, plus the ring of side neighbours the Horn border needs. */
export function childTiles(tile: Tile, withRing: boolean): { core: Tile[]; ring: Tile[] } {
  const n = 2 ** (ZC - tile.z)
  const core: Tile[] = []
  const ring: Tile[] = []
  const x0 = tile.x * n
  const y0 = tile.y * n
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) core.push({ z: ZC, x: x0 + i, y: y0 + j })
  if (withRing) {
    for (let i = 0; i < n; i++) {
      ring.push({ z: ZC, x: x0 + i, y: y0 - 1 }, { z: ZC, x: x0 + i, y: y0 + n })
      ring.push({ z: ZC, x: x0 - 1, y: y0 + i }, { z: ZC, x: x0 + n, y: y0 + i })
    }
  }
  return { core, ring }
}

function createFetcher(log: Fetched[]) {
  const archives = new Map<string, PMTiles>()
  const open = (url: string) => {
    let a = archives.get(url)
    if (!a) {
      a = new PMTiles(countingSource(url, log))
      archives.set(url, a)
    }
    return a
  }
  return {
    open,
    async tile(t: Tile): Promise<ArrayBuffer | undefined> {
      const url = t.z <= 12 ? 'https://download.mapterhorn.com/planet.pmtiles' : regionalUrl(t)
      return (await open(url).getZxy(t.z, t.x, t.y))?.data
    },
  }
}

async function decode(bytes: ArrayBuffer) {
  const bitmap = await createImageBitmap(new Blob([bytes]), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2D canvas')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

async function pool<T>(items: T[], run: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) await run(items[next++] as T)
    }),
  )
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)

export interface SlopeTileResult {
  tile: Tile
  children: number
  ringTiles: number
  missing: number
  requests: { total: number; header: number; directory: number; tile: number }
  /** Bytes that crossed the network (range bodies). */
  bytes: { total: number; tiles: number; core: number; overhead: number }
  downloadMs: number
  /** Totals over the tile's children, and the median of one child. */
  decodeMs: { total: number; median: number }
  hornMs: { total: number; median: number }
  reduceMs: number
  encodeMs: number
  /** decode + horn + reduce + encode, the work that must stay off the main thread. */
  cpuMs: number
  blocking: { longestMs: number }
}

/** One slope tile at `tile.z`, computed from Zc children: download, then CPU, each timed. */
async function slopeTile(tile: Tile, withRing: boolean): Promise<SlopeTileResult> {
  const log: Fetched[] = []
  const fetcher = createFetcher(log)
  const { core, ring } = childTiles(tile, withRing)
  const all = [...core, ...ring]
  const bytes = new Map<string, ArrayBuffer>()
  const key = (t: Tile) => `${t.x}/${t.y}`
  const t0 = performance.now()
  await pool(all, async (t) => {
    const data = await fetcher.tile(t)
    if (data) bytes.set(key(t), data)
  })
  const downloadMs = performance.now() - t0

  const lat = tileCentreLatitude(ZC, core[0]?.y ?? 0)
  const cell = metersPerPixel(lat, ZC)
  const n = 2 ** (ZC - tile.z)
  const block = n
  const outSize = SIZE
  const classes = new Uint8Array(outSize * outSize)
  const decodeEach: number[] = []
  const hornEach: number[] = []
  let reduceMs = 0
  let longest = 0
  const noNeighbours: undefined[] = Array.from({ length: 8 }, () => undefined)
  for (let k = 0; k < all.length; k++) {
    const t = all[k] as Tile
    const raw = bytes.get(key(t))
    if (!raw) continue
    const a = performance.now()
    const image = await decode(raw)
    const b = performance.now()
    decodeEach.push(b - a)
    // Ring tiles are decoded (T009 decodes whole neighbour images) but not slope-computed.
    if (k >= core.length) continue
    const padded = padElevation(decodeTerrariumTile(image.data), image.width, noNeighbours)
    const slope = slopeDegreesPadded(padded, image.width, image.height, cell)
    const c = performance.now()
    hornEach.push(c - b)
    // Max-reduce: each output pixel takes the highest class of the block x block pixels it covers.
    const ci = (t.x - tile.x * n) * (SIZE / n)
    const cj = (t.y - tile.y * n) * (SIZE / n)
    for (let py = 0; py < SIZE / n; py++) {
      for (let px = 0; px < SIZE / n; px++) {
        let best = 0
        for (let by = 0; by < block; by++) {
          const row = (py * block + by) * image.width + px * block
          for (let bx = 0; bx < block; bx++) {
            const cls = slopeClass(slope[row + bx] ?? 0) ?? 0
            if (cls > best) best = cls
          }
        }
        classes[(cj + py) * outSize + ci + px] = best
      }
    }
    const d = performance.now()
    reduceMs += d - c
    longest = Math.max(longest, d - a)
  }
  const e0 = performance.now()
  const rgba = new Uint8ClampedArray(outSize * outSize * 4)
  for (let i = 0; i < classes.length; i++) {
    rgba[i * 4] = classes[i] ?? 0
    rgba[i * 4 + 3] = classes[i] ? 255 : 0
  }
  const canvas = new OffscreenCanvas(outSize, outSize)
  canvas.getContext('2d')?.putImageData(new ImageData(rgba, outSize, outSize), 0, 0)
  await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()
  const encodeMs = performance.now() - e0

  const header = log.filter((f) => f.offset === 0)
  const tileBytes = sum([...bytes.values()].map((b) => b.byteLength))
  const decodeTotal = sum(decodeEach)
  const hornTotal = sum(hornEach)
  return {
    tile,
    children: core.length,
    ringTiles: ring.length,
    missing: all.length - bytes.size,
    requests: {
      total: log.length,
      header: header.length,
      directory: log.length - header.length - bytes.size,
      tile: bytes.size,
    },
    bytes: {
      total: sum(log.map((f) => f.bytes)),
      tiles: tileBytes,
      core: sum(core.map((t) => bytes.get(key(t))?.byteLength ?? 0)),
      overhead: sum(log.map((f) => f.bytes)) - tileBytes,
    },
    downloadMs,
    decodeMs: { total: decodeTotal, median: median(decodeEach) },
    hornMs: { total: hornTotal, median: median(hornEach) },
    reduceMs,
    encodeMs,
    cpuMs: decodeTotal + hornTotal + reduceMs + encodeMs,
    blocking: { longestMs: longest },
  }
}

export interface FirstReadResult {
  url: string
  headerMs: number
  headerRequests: number
  headerBytes: number
  firstTileMs: number
  firstTileRequests: number
  firstTileBytes: number
  tileBytes: number
  secondTileMs: number
  secondTileRequests: number
}

/** Cold read of an archive: header and root directory, then a first tile, then a second one. */
async function firstRead(tile: Tile, planet: boolean): Promise<FirstReadResult> {
  const log: Fetched[] = []
  const fetcher = createFetcher(log)
  const url = planet ? 'https://download.mapterhorn.com/planet.pmtiles' : regionalUrl(tile)
  const archive = fetcher.open(url)
  const a = performance.now()
  await archive.getHeader()
  const headerMs = performance.now() - a
  const headerRequests = log.length
  const headerBytes = sum(log.map((f) => f.bytes))
  const b = performance.now()
  const first = await archive.getZxy(tile.z, tile.x, tile.y)
  const firstTileMs = performance.now() - b
  const firstTileRequests = log.length - headerRequests
  const firstTileBytes = sum(log.map((f) => f.bytes)) - headerBytes
  const before = log.length
  const c = performance.now()
  await archive.getZxy(tile.z, tile.x + 1, tile.y)
  return {
    url,
    headerMs,
    headerRequests,
    headerBytes,
    firstTileMs,
    firstTileRequests,
    firstTileBytes,
    tileBytes: first?.data.byteLength ?? 0,
    secondTileMs: performance.now() - c,
    secondTileRequests: log.length - before,
  }
}

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf: Uint8Array) {
  let c = 0xffffffff
  for (const b of buf) c = (CRC[(c ^ b) & 0xff] as number) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate')
  const writer = stream.writable.getWriter()
  writer.write(data)
  writer.close()
  return new Uint8Array(await new Response(stream.readable).arrayBuffer())
}

function chunk(type: string, body: Uint8Array) {
  const out = new Uint8Array(12 + body.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, body.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(body, 8)
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)))
  return out
}

/**
 * A minimal PNG writer: 8-bit grey (colour type 0) or indexed with 4 or 8 bits (colour type 3,
 * transparent entry 0). Picks the smaller of filter none and filter up for the whole image.
 */
async function writePng(
  samples: Uint8Array,
  size: number,
  mode: { kind: 'grey' } | { kind: 'indexed'; depth: 4 | 8; palette: number[][] },
): Promise<number> {
  const depth = mode.kind === 'grey' ? 8 : mode.depth
  const rowBytes = Math.ceil((size * depth) / 8)
  const rows = new Uint8Array(rowBytes * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = samples[y * size + x] as number
      if (depth === 4)
        rows[y * rowBytes + (x >> 1)] = (rows[y * rowBytes + (x >> 1)] ?? 0) | (x & 1 ? v : v << 4)
      else rows[y * rowBytes + x] = v
    }
  }
  const sizes: number[] = []
  const bodies: Uint8Array[] = []
  for (const filter of [0, 2]) {
    const raw = new Uint8Array(new ArrayBuffer((rowBytes + 1) * size))
    for (let y = 0; y < size; y++) {
      raw[y * (rowBytes + 1)] = filter
      for (let i = 0; i < rowBytes; i++) {
        const up = filter === 2 && y > 0 ? (rows[(y - 1) * rowBytes + i] as number) : 0
        raw[y * (rowBytes + 1) + 1 + i] = ((rows[y * rowBytes + i] as number) - up) & 255
      }
    }
    const z = await deflate(raw)
    sizes.push(z.length)
    bodies.push(z)
  }
  const best = bodies[(sizes[0] ?? 0) <= (sizes[1] ?? 0) ? 0 : 1] as Uint8Array
  const head = new Uint8Array(13)
  const hv = new DataView(head.buffer)
  hv.setUint32(0, size)
  hv.setUint32(4, size)
  head[8] = depth
  head[9] = mode.kind === 'grey' ? 0 : 3
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head)]
  if (mode.kind === 'indexed') {
    parts.push(
      chunk('PLTE', Uint8Array.from(mode.palette.flatMap((c) => [c[0], c[1], c[2]] as number[]))),
    )
    parts.push(chunk('tRNS', Uint8Array.from(mode.palette.map((c) => c[3] as number))))
  }
  parts.push(chunk('IDAT', best), chunk('IEND', new Uint8Array(0)))
  return sum(parts.map((p) => p.length))
}

/** Lossless WebP of a one-channel image, through the browser's encoder (quality 1 is lossless). */
async function webpLossless(samples: Uint8Array, size: number, scale: number): Promise<number> {
  const rgba = new Uint8ClampedArray(size * size * 4)
  for (let i = 0; i < samples.length; i++) {
    const v = Math.min(255, (samples[i] as number) * scale)
    rgba[i * 4] = v
    rgba[i * 4 + 1] = v
    rgba[i * 4 + 2] = v
    rgba[i * 4 + 3] = 255
  }
  const canvas = new OffscreenCanvas(size, size)
  canvas.getContext('2d')?.putImageData(new ImageData(rgba, size, size), 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 1 })
  if (blob.type !== 'image/webp') throw new Error(`webp not encoded: ${blob.type}`)
  return blob.size
}

const stats = (v: number[]) => ({
  n: v.length,
  total: sum(v),
  mean: v.length ? sum(v) / v.length : 0,
  median: median(v),
  min: v.length ? Math.min(...v) : 0,
  max: v.length ? Math.max(...v) : 0,
})

/** Colours as the slope layer paints them: transparent, then the four risc classes. */
const PALETTE = [
  [0, 0, 0, 0],
  [0xf2, 0xd3, 0x3b, 255],
  [0xf2, 0x9a, 0x2e, 255],
  [0xe5, 0x48, 0x2f, 255],
  [0x9b, 0x3f, 0xb5, 255],
]

/** Class index 1 to 4 for 30, 35, 40, 45 degrees; 0 below 30. */
const classIndex = (deg: number) => {
  const c = slopeClass(deg)
  return c === null ? 0 : (c - 25) / 5
}

/** The highest class of each 2 x 2 block of a 2 x 2 group of tiles, as one 512 px tile. */
function reduceGroup(children: (Uint8Array | undefined)[]): Uint8Array {
  const out = new Uint8Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const child = children[(y >> 8) * 2 + (x >> 8)]
      if (!child) continue
      const lx = (x & 255) * 2
      const ly = (y & 255) * 2
      out[y * SIZE + x] = Math.max(
        child[ly * SIZE + lx] as number,
        child[ly * SIZE + lx + 1] as number,
        child[(ly + 1) * SIZE + lx] as number,
        child[(ly + 1) * SIZE + lx + 1] as number,
      )
    }
  }
  return out
}

/**
 * The precomputed option: one z10 tile worth of z13 data (8 x 8 tiles) is turned into class
 * tiles at z13, z12, z11 and z10 (max-class reduce) and degree tiles at z13, each encoded
 * several ways. Reports bytes, build time and the cost of a client reading one tile.
 */
async function precompute(tile10: Tile) {
  const log: Fetched[] = []
  const fetcher = createFetcher(log)
  const n = 8
  const x0 = tile10.x * n
  const y0 = tile10.y * n
  const key = (x: number, y: number) => `${x}/${y}`
  const raw = new Map<string, ArrayBuffer>()
  const wanted: Tile[] = []
  for (let y = y0 - 1; y <= y0 + n; y++) {
    for (let x = x0 - 1; x <= x0 + n; x++) {
      const corner = (x < x0 || x >= x0 + n) && (y < y0 || y >= y0 + n)
      if (!corner) wanted.push({ z: ZC, x, y })
    }
  }
  await pool(wanted, async (t) => {
    const d = await fetcher.tile(t)
    if (d) raw.set(key(t.x, t.y), d)
  })
  const images = new Map<string, Uint8ClampedArray>()
  const decodeMs: number[] = []
  for (const t of wanted) {
    const r = raw.get(key(t.x, t.y))
    if (!r) continue
    const a = performance.now()
    images.set(key(t.x, t.y), (await decode(r)).data)
    decodeMs.push(performance.now() - a)
  }

  const cell = metersPerPixel(tileCentreLatitude(ZC, y0 + n / 2), ZC)
  const classes = new Map<string, Uint8Array>()
  const degrees = new Map<string, Uint8Array>()
  const hornMs: number[] = []
  for (let y = y0; y < y0 + n; y++) {
    for (let x = x0; x < x0 + n; x++) {
      const centre = images.get(key(x, y))
      if (!centre) continue
      const a = performance.now()
      const around = [
        [-1, -1],
        [0, -1],
        [1, -1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ].map(([dx, dy]) =>
        dx !== 0 && dy !== 0 ? undefined : images.get(key(x + (dx as number), y + (dy as number))),
      )
      const padded = padElevation(decodeTerrariumTile(centre), SIZE, around)
      const slope = slopeDegreesPadded(padded, SIZE, SIZE, cell)
      const cls = new Uint8Array(SIZE * SIZE)
      const deg = new Uint8Array(SIZE * SIZE)
      for (let i = 0; i < slope.length; i++) {
        cls[i] = classIndex(slope[i] as number)
        deg[i] = Math.min(255, Math.round((slope[i] as number) * 2))
      }
      hornMs.push(performance.now() - a)
      classes.set(key(x, y), cls)
      degrees.set(key(x, y), deg)
    }
  }

  // Levels: z13 from Horn, then 2 x 2 max-reduce up to z10.
  const levels: { z: number; tiles: Map<string, Uint8Array> }[] = [{ z: 13, tiles: classes }]
  const reduceMs: number[] = []
  for (let z = 12; z >= 10; z--) {
    const below = (levels[levels.length - 1] as { tiles: Map<string, Uint8Array> }).tiles
    const per = 2 ** (13 - z)
    const tiles = new Map<string, Uint8Array>()
    for (let j = 0; j < n / per; j++) {
      for (let i = 0; i < n / per; i++) {
        const ax = x0 / per + i
        const ay = y0 / per + j
        const kids = [0, 1, 2, 3].map((k) => below.get(key(ax * 2 + (k & 1), ay * 2 + (k >> 1))))
        const a = performance.now()
        tiles.set(key(x0 / per + i, y0 / per + j), reduceGroup(kids))
        reduceMs.push(performance.now() - a)
      }
    }
    levels.push({ z, tiles })
  }

  const indexed4 = { kind: 'indexed', depth: 4, palette: PALETTE } as const
  const indexed8 = { kind: 'indexed', depth: 8, palette: PALETTE } as const
  const encodeMs: Record<string, number[]> = { png4: [], png8: [], webp: [] }
  const classBytes: Record<string, Record<string, number[]>> = {}
  const empty: Record<string, number> = {}
  let sampleCheck = ''
  for (const { z, tiles } of levels) {
    classBytes[`z${z}`] = { png4: [], png8: [], webp: [] }
    empty[`z${z}`] = 0
    for (const cls of tiles.values()) {
      if (!cls.some((v) => v > 0)) empty[`z${z}`] = (empty[`z${z}`] ?? 0) + 1
      for (const [name, fn] of [
        ['png4', () => writePng(cls, SIZE, indexed4)],
        ['png8', () => writePng(cls, SIZE, indexed8)],
        ['webp', () => webpLossless(cls, SIZE, 60)],
      ] as const) {
        const a = performance.now()
        classBytes[`z${z}`]?.[name]?.push(await fn())
        if (z === 13) encodeMs[name]?.push(performance.now() - a)
      }
    }
  }
  const degreeBytes: Record<string, number[]> = { png8: [], webp: [] }
  const degreeEncodeMs: number[] = []
  for (const deg of degrees.values()) {
    const a = performance.now()
    degreeBytes.png8?.push(await writePng(deg, SIZE, { kind: 'grey' }))
    degreeEncodeMs.push(performance.now() - a)
    degreeBytes.webp?.push(await webpLossless(deg, SIZE, 1))
  }

  // Is the browser's WebP really lossless? Round-trip one class tile.
  {
    const cls = classes.values().next().value as Uint8Array
    const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let i = 0; i < cls.length; i++) {
      rgba.set(
        [(cls[i] as number) * 60, (cls[i] as number) * 60, (cls[i] as number) * 60, 255],
        i * 4,
      )
    }
    const canvas = new OffscreenCanvas(SIZE, SIZE)
    canvas.getContext('2d')?.putImageData(new ImageData(rgba, SIZE, SIZE), 0, 0)
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 1 })
    const back = await decode(await blob.arrayBuffer())
    let diff = 0
    for (let i = 0; i < cls.length; i++) if (back.data[i * 4] !== (cls[i] as number) * 60) diff++
    sampleCheck = `${diff} differing pixels of ${cls.length}`
  }

  // Client: what reading one precomputed tile costs to turn into pixels.
  const clientDecode: Record<string, number[]> = { png4: [], webp: [] }
  for (const cls of [...(levels[1] as { tiles: Map<string, Uint8Array> }).tiles.values()]) {
    // Indicative only: an RGBA image encoded by the browser (not the palette PNG of writePng),
    // decoded at z12 only. createImageBitmap decodes off the throttled thread.
    const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let i = 0; i < cls.length; i++) rgba.set(PALETTE[cls[i] as number] as number[], i * 4)
    const canvas = new OffscreenCanvas(SIZE, SIZE)
    canvas.getContext('2d')?.putImageData(new ImageData(rgba, SIZE, SIZE), 0, 0)
    for (const [name, type] of [
      ['png4', 'image/png'],
      ['webp', 'image/webp'],
    ] as const) {
      const blob = await canvas.convertToBlob({ type, quality: 1 })
      const buf = await blob.arrayBuffer()
      const a = performance.now()
      const bitmap = await createImageBitmap(new Blob([buf]))
      bitmap.close()
      clientDecode[name]?.push(performance.now() - a)
    }
  }

  return {
    tile: tile10,
    z13Tiles: classes.size,
    fetchedDem: raw.size,
    demBytes: stats([...raw.values()].map((b) => b.byteLength)),
    build: {
      decodeMsPerTile: stats(decodeMs),
      hornClassifyMsPerTile: stats(hornMs),
      reduceMsPerTile: stats(reduceMs),
      encodeMsPerZ13Tile: Object.fromEntries(
        Object.entries(encodeMs).map(([k, v]) => [k, stats(v)]),
      ),
      degreeEncodeMs: stats(degreeEncodeMs),
    },
    classBytes: Object.fromEntries(
      Object.entries(classBytes).map(([z, f]) => [
        z,
        Object.fromEntries(Object.entries(f).map(([k, v]) => [k, stats(v)])),
      ]),
    ),
    emptyTiles: empty,
    degreeBytes: Object.fromEntries(Object.entries(degreeBytes).map(([k, v]) => [k, stats(v)])),
    webpLosslessCheck: sampleCheck,
    clientDecodeMs: Object.fromEntries(Object.entries(clientDecode).map(([k, v]) => [k, stats(v)])),
  }
}

export type Job =
  | { op: 'precompute'; tile: Tile }
  | { op: 'slope-tile'; tile: Tile; withRing: boolean }
  | { op: 'first-read'; tile: Tile; planet: boolean }
  | { op: 'probe'; url: string; length: number }
  | { op: 'cpu-probe' }

/** Download speed check: one range request, reports bytes and wall time. */
async function probe(url: string, length: number) {
  const t0 = performance.now()
  const response = await fetch(url, {
    cache: 'no-store',
    headers: { Range: `bytes=0-${length - 1}` },
  })
  const data = await response.arrayBuffer()
  return { bytes: data.byteLength, ms: performance.now() - t0 }
}

/** A fixed busy loop, to see whether CPU throttling reaches this thread. */
function cpuProbe() {
  const t0 = performance.now()
  let s = 0
  for (let i = 0; i < 5e7; i++) s += Math.sqrt(i)
  return { ms: performance.now() - t0, s }
}

export async function zminRun(job: Job) {
  if (job.op === 'precompute') return precompute(job.tile)
  if (job.op === 'slope-tile') return slopeTile(job.tile, job.withRing)
  if (job.op === 'first-read') return firstRead(job.tile, job.planet)
  if (job.op === 'probe') return probe(job.url, job.length)
  return cpuProbe()
}

const scope = globalThis as unknown as {
  zminRun?: typeof zminRun
  onmessage?: (e: MessageEvent<{ id: number; job: Job }>) => void
  postMessage?: (m: unknown) => void
}
scope.zminRun = zminRun
if (typeof document === 'undefined') {
  scope.onmessage = async (e) => {
    try {
      scope.postMessage?.({ id: e.data.id, result: await zminRun(e.data.job) })
    } catch (error) {
      scope.postMessage?.({ id: e.data.id, error: String(error) })
    }
  }
}
