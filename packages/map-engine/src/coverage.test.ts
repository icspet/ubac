import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import {
  COARSE_RESOLUTION_M,
  COVERAGE_ZOOM,
  createViewSourceReader,
  creditHtml,
  isCoarse,
  parseCoverageTile,
  type SourceInfo,
  sourcesAt,
  tilePosition,
} from './coverage'

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)))
const ANETO_TILE = fixture('coverage-aneto-14-8221-6043.mvt')
const CHAMONIX_TILE = fixture('coverage-chamonix-14-8504-5833.mvt')
const attribution = JSON.parse(
  readFileSync(new URL('./fixtures/attribution.json', import.meta.url), 'utf8'),
) as (SourceInfo & { source: string })[]

/** Centre of a z14 tile, as [lng, lat]. */
function centreOf(x: number, y: number): [number, number] {
  const n = 2 ** COVERAGE_ZOOM
  const lng = ((x + 0.5) / n) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI
  return [lng, lat]
}
const ANETO = centreOf(8221, 6043)
const CHAMONIX = centreOf(8504, 5833)

// Minimal MVT writer, only to build tiles with holes and overlaps that the real fixtures lack.
const varint = (n: number): number[] => {
  const out: number[] = []
  let v = n
  while (v > 127) {
    out.push((v % 128) | 128)
    v = Math.floor(v / 128)
  }
  out.push(v)
  return out
}
const field = (num: number, wire: number, body: number[]) => [...varint(num * 8 + wire), ...body]
const bytesOf = (num: number, body: number[]) => field(num, 2, [...varint(body.length), ...body])
const zig = (n: number) => (n << 1) ^ (n >> 31)
const text = (s: string) => [...new TextEncoder().encode(s)]

/** One layer `coverage` with `source` polygons; each polygon is a list of rings of [x, y]. */
function encodeTile(features: { source: string; rings: [number, number][][] }[], extent = 4096) {
  const layer: number[] = [...bytesOf(1, text('coverage'))]
  const values = [...new Set(features.map((f) => f.source))]
  for (const f of features) {
    const geometry: number[] = []
    for (const ring of f.rings) {
      let [cx, cy] = ring[0] as [number, number]
      geometry.push(...varint((1 << 3) | 1), ...varint(zig(cx)), ...varint(zig(cy)))
      geometry.push(...varint(((ring.length - 1) << 3) | 2))
      for (const [x, y] of ring.slice(1)) {
        geometry.push(...varint(zig(x - cx)), ...varint(zig(y - cy)))
        cx = x
        cy = y
      }
      geometry.push(...varint((1 << 3) | 7))
    }
    const tags = [...varint(0), ...varint(values.indexOf(f.source))]
    layer.push(
      ...bytesOf(2, [
        ...bytesOf(2, tags),
        ...field(3, 0, varint(3)),
        ...bytesOf(4, geometry),
      ]),
    )
  }
  layer.push(...bytesOf(3, text('source')))
  for (const v of values) layer.push(...bytesOf(4, bytesOf(1, text(v))))
  layer.push(...field(5, 0, varint(extent)), ...field(15, 0, varint(2)))
  return new Uint8Array(bytesOf(3, layer))
}

const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

describe('tilePosition', () => {
  it('finds the z14 tile and the position inside it', () => {
    const p = tilePosition(...ANETO, COVERAGE_ZOOM)
    expect([p.x, p.y]).toEqual([8221, 6043])
    expect(p.fx).toBeCloseTo(0.5, 6)
    expect(p.fy).toBeCloseTo(0.5, 6)
  })
})

describe('parseCoverageTile', () => {
  it('reads the sources of a real gzipped Mapterhorn tile', async () => {
    const tile = await parseCoverageTile(ANETO_TILE)
    expect(tile.features.map((f) => f.source).sort()).toEqual(['es2a', 'es5a', 'es5c', 'glo30'])
    expect(tile.extent).toBeGreaterThan(0)
  })

  it('reads an uncompressed tile as well', async () => {
    const plain = new Uint8Array(await new Response(new Blob([ANETO_TILE]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    const tile = await parseCoverageTile(plain)
    expect(tile.features).toHaveLength(4)
  })

  it('rejects bytes that are not a tile, naming the cause', async () => {
    await expect(parseCoverageTile(new Uint8Array([0x1f, 0x8b, 1, 2, 3]))).rejects.toThrow(/coverage tile/i)
  })
})

describe('sourcesAt', () => {
  it('lists every source whose polygon holds the point', async () => {
    const tile = await parseCoverageTile(ANETO_TILE)
    const at = sourcesAt(tile, 0.5, 0.5)
    expect(at).toContain('glo30')
    expect(at).toContain('es2a')
  })

  it('leaves a hole out and keeps the ring around it', async () => {
    const tile = await parseCoverageTile(
      encodeTile([
        { source: 'ring', rings: [square(0, 0, 4096, 4096), square(1000, 1000, 3000, 3000)] },
        { source: 'corner', rings: [square(0, 0, 500, 500)] },
      ]),
    )
    expect(sourcesAt(tile, 0.5, 0.5)).toEqual([])
    expect(sourcesAt(tile, 0.1, 0.9)).toEqual(['ring'])
    expect(sourcesAt(tile, 0.05, 0.05).sort()).toEqual(['corner', 'ring'])
  })
})

/** Reader over the fixture tiles and attribution, with call counters. */
function reader(over: Partial<Parameters<typeof createViewSourceReader>[0]> = {}) {
  const getTile = vi.fn(async (z: number, x: number, y: number) => {
    if (z === 14 && x === 8221 && y === 6043) return ANETO_TILE
    if (z === 14 && x === 8504 && y === 5833) return CHAMONIX_TILE
    return undefined
  })
  const loadAttribution = vi.fn(async () => attribution)
  const read = createViewSourceReader({ getTile, loadAttribution, ...over })
  return { read, getTile, loadAttribution }
}

describe('createViewSourceReader', () => {
  it('returns the finest source with its name, resolution, producer and licence', async () => {
    const { read } = reader()
    const result = await read(...ANETO)
    expect(result).toMatchObject({
      status: 'known',
      source: 'es2a',
      resolution: 2,
      license: 'CC BY 4.0',
    })
    if (result.status !== 'known') throw new Error('expected a known source')
    expect(result.name).toContain('MDT02')
    expect(result.producer).toContain('scne.es')
  })

  it('picks the finest of the overlapping polygons in another place', async () => {
    const { read } = reader()
    expect(await read(...CHAMONIX)).toMatchObject({ status: 'known', resolution: 0.5 })
  })

  it('downloads the attribution once for the session', async () => {
    const { read, loadAttribution } = reader()
    await read(...ANETO)
    await read(...CHAMONIX)
    expect(loadAttribution).toHaveBeenCalledTimes(1)
  })

  it('asks for the attribution again after a failed download', async () => {
    const loadAttribution = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(attribution)
    const { read } = reader({ loadAttribution })
    const first = await read(...ANETO)
    expect(first).toMatchObject({ status: 'unknown' })
    expect(first.status === 'unknown' && first.reason).toContain('offline')
    expect(await read(...ANETO)).toMatchObject({ status: 'known' })
  })

  it('says unknown when the coverage tile is missing', async () => {
    const { read } = reader()
    expect(await read(0, 0)).toMatchObject({ status: 'unknown' })
  })

  it('says unknown, with the cause, when the tile read fails', async () => {
    const { read } = reader({
      getTile: async () => {
        throw new Error('HTTP 503')
      },
    })
    const result = await read(...ANETO)
    expect(result.status === 'unknown' && result.reason).toContain('HTTP 503')
  })

  it('says unknown when a covering source has no attribution entry', async () => {
    const { read } = reader({ loadAttribution: async () => attribution.filter((s) => s.source !== 'es2a') })
    expect(await read(...ANETO)).toMatchObject({ status: 'unknown' })
  })

  it('says unknown for bytes that are not a tile', async () => {
    const { read } = reader({ getTile: async () => gzipSync(new Uint8Array([9, 9, 9])) })
    expect(await read(...ANETO)).toMatchObject({ status: 'unknown' })
  })

  it('rejects when the request is aborted, instead of saying unknown', async () => {
    const { read } = reader()
    const ctl = new AbortController()
    ctl.abort()
    await expect(read(...ANETO, ctl.signal)).rejects.toThrow()
  })
})

describe('isCoarse', () => {
  it('flags data coarser than the 7 m cells the slope is computed on', () => {
    expect(COARSE_RESOLUTION_M).toBe(7)
    expect(isCoarse(30)).toBe(true)
    expect(isCoarse(10)).toBe(true)
    expect(isCoarse(5)).toBe(false)
    expect(isCoarse(2)).toBe(false)
    expect(isCoarse(7)).toBe(false)
  })
})

describe('creditHtml', () => {
  const source: SourceInfo = {
    source: 'x',
    name: 'Terrain <b>model</b>',
    producer: 'Agency & "Co"',
    license: 'CC BY 4.0',
    website: 'https://example.org/dtm?a=1&b=2',
    resolution: 2,
  }

  it('escapes the text and links an https website', () => {
    const html = creditHtml(source)
    expect(html).toContain('&lt;b&gt;model&lt;/b&gt;')
    expect(html).toContain('Agency &amp; &quot;Co&quot;')
    expect(html).toContain('<a href="https://example.org/dtm?a=1&amp;b=2"')
    expect(html).toContain('CC BY 4.0')
  })

  it('does not link a website that is not https', () => {
    const html = creditHtml({ ...source, website: 'javascript:alert(1)' })
    expect(html).not.toContain('<a')
    expect(html).not.toContain('javascript')
  })
})
