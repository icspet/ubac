import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  FAKE_SIZE,
  fakeArchive,
  fakeDecode,
  fakeDemBytes,
  fakeServer,
  MemorySource,
} from './fake-server'
import { createHttp } from './http'
import { readManifest } from './manifest'
import { readClassPng } from './png'
import { snapToZp, tileBbox } from './regions'
import { runBuild } from './run'

const ARCHIVE_URL = 'https://download.mapterhorn.com/6-32-23.pmtiles'
const ATTRIBUTION_URL = 'https://download.mapterhorn.com/attribution.json'
const BOX = {
  ...tileBbox(13, 4110, 3020),
  east: tileBbox(13, 4111, 3020).east,
  south: tileBbox(13, 4110, 3021).south,
}
const REGIONS = { test: { bbox: BOX } }
const WEST = 4110
const dem = (tx: number) => fakeDemBytes((x) => (tx === WEST ? 6.5 * x : 6.5 * FAKE_SIZE + 9 * x))
const archiveBytes = () =>
  fakeArchive(
    [
      [4110, 3020],
      [4111, 3020],
      [4110, 3021],
      [4111, 3021],
    ].map(([x, y]) => ({ z: 13, x: x as number, y: y as number, data: dem(x as number) })),
  )

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'run-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function world(etag = '"v1"') {
  const server = fakeServer(
    new Map([
      [ARCHIVE_URL, { bytes: archiveBytes(), etag }],
      [ATTRIBUTION_URL, { bytes: new TextEncoder().encode('{"sources":["x"]}'), etag: '"att"' }],
    ]),
  )
  const http = createHttp({ fetch: server.fetch, sleep: async () => {}, baseDelayMs: 1 })
  const lines: string[] = []
  const run = (over: Record<string, unknown> = {}) =>
    runBuild({
      dir,
      region: 'test',
      regions: REGIONS,
      http,
      decode: fakeDecode,
      tileSize: FAKE_SIZE,
      // The fake box is four z13 tiles: no snapping, unless a test asks for it.
      snapZoom: 13,
      log: (line) => lines.push(line),
      now: () => new Date('2026-12-18T10:00:00.000Z'),
      ...over,
    })
  return { server, http, run, lines }
}
const out = () => join(dir, 'slope-6-32-23.pmtiles')
const tileReads = (server: ReturnType<typeof fakeServer>) =>
  server.log.filter(
    (r) => r.method === 'GET' && r.range && r.range[1] - r.range[0] + 1 === FAKE_SIZE ** 2 * 4,
  ).length
const gets = (server: ReturnType<typeof fakeServer>) =>
  server.log.filter((r) => r.method === 'GET').length

describe('runBuild', () => {
  it('builds the archive, a manifest entry, and leaves no temp file', async () => {
    const { run } = world()
    const report = await run()
    expect(report.skipped).toEqual([])
    expect(report.built).toHaveLength(1)
    expect(readdirSync(dir).sort()).toEqual(['cache', 'manifest.json', 'slope-6-32-23.pmtiles'])

    const archive = new PMTiles(new MemorySource(new Uint8Array(readFileSync(out()))))
    const header = await archive.getHeader()
    expect([header.minZoom, header.maxZoom]).toEqual([8, 13])
    const tile = await archive.getZxy(13, 4110, 3020)
    expect(readClassPng(new Uint8Array(tile?.data as ArrayBuffer)).width).toBe(FAKE_SIZE)

    const entry = readManifest(dir).regions['6-32-23']
    expect(entry).toMatchObject({
      file: 'slope-6-32-23.pmtiles',
      node: process.version,
      builtAt: '2026-12-18T10:00:00.000Z',
      boxes: [BOX],
      baseZoom: 13,
      pyramidZoom: 8,
      tiles: 9,
      tilesByZoom: { 13: 4, 8: 1 },
      edgeRepeats: 8,
      overscaledTiles: 0,
    })
    // The planet archive was asked for the tiles the regional one lacks; this fake has none.
    expect(entry?.sources).toEqual([
      expect.objectContaining({ name: '6-32-23', url: ARCHIVE_URL, etag: '"v1"' }),
      expect.objectContaining({ name: 'planet', etag: null }),
    ])
    expect(entry?.codeHash).toMatch(/^[0-9a-f]{64}$/)
    expect(entry?.classShare.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(entry?.bytes).toBe(statSync(out()).size)
  })

  it('stores the archive metadata with the sources, the hash and the attribution', async () => {
    const { run } = world()
    await run()
    const archive = new PMTiles(new MemorySource(new Uint8Array(readFileSync(out()))))
    const meta = (await archive.getMetadata()) as Record<string, unknown>
    expect(JSON.stringify(meta)).toContain('"6-32-23"')
    expect(JSON.stringify(meta)).toContain('v1')
    expect(meta.attribution).toMatch(/Mapterhorn/)
    expect(JSON.stringify(meta.sources)).toContain('"x"')
  })

  it('skips an unchanged region: no tile read, same bytes, same manifest', async () => {
    const { run, server } = world()
    await run()
    const bytes = readFileSync(out())
    const manifest = readFileSync(join(dir, 'manifest.json'), 'utf8')
    const before = gets(server)
    const report = await run()
    expect(report.built).toEqual([])
    expect(report.skipped).toEqual([{ name: '6-32-23', reason: 'unchanged' }])
    expect(gets(server)).toBe(before)
    expect(readFileSync(out()).equals(bytes)).toBe(true)
    expect(readFileSync(join(dir, 'manifest.json'), 'utf8')).toBe(manifest)
  })

  it('warns about an archive over the size limit, built now or skipped as up to date', async () => {
    const { run } = world()
    const built = await run({ maxArchiveBytes: 100 })
    expect(built.warnings).toEqual([expect.stringContaining('slope-6-32-23.pmtiles')])
    const skipped = await run({ maxArchiveBytes: 100 })
    expect(skipped.built).toEqual([])
    expect(skipped.warnings).toEqual(built.warnings)
  })

  it('gives no size warning for archives within the limit', async () => {
    const { run } = world()
    expect((await run()).warnings).toEqual([])
  })

  it('rebuilds when the ETag changes, and downloads the tiles again', async () => {
    const first = world('"v1"')
    await first.run()
    const second = world('"v2"')
    const report = await second.run()
    expect(report.built).toHaveLength(1)
    expect(tileReads(second.server)).toBeGreaterThan(0)
    expect(readManifest(dir).regions['6-32-23']?.sources[0]?.etag).toBe('"v2"')
  })

  it('rebuilds on --force from the disk cache, with no new tile read', async () => {
    const { run, server } = world()
    await run()
    const reads = tileReads(server)
    expect(reads).toBeGreaterThan(0)
    const report = await run({ force: true })
    expect(report.built).toHaveLength(1)
    expect(tileReads(server)).toBe(reads)
  })

  it('fails on a 5xx tile read and leaves no archive and no manifest entry', async () => {
    const { run, server } = world()
    server.faults = (r) =>
      r.range && r.range[1] - r.range[0] + 1 === FAKE_SIZE ** 2 * 4 ? 503 : undefined
    await expect(run()).rejects.toThrow(/503/)
    expect(existsSync(out())).toBe(false)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
    expect(readManifest(dir).regions).toEqual({})
  })

  it('fails on a network error the same way', async () => {
    const { run, server } = world()
    server.faults = (r) =>
      r.range && r.range[1] - r.range[0] + 1 === FAKE_SIZE ** 2 * 4
        ? new TypeError('fetch failed')
        : undefined
    await expect(run()).rejects.toThrow(/fetch failed/)
    expect(existsSync(out())).toBe(false)
  })

  it('fails on a tile the decoder cannot read, and writes no flat tile for it', async () => {
    const { run } = world()
    await expect(
      run({
        decode: async (b: ArrayBuffer) => {
          if (b.byteLength === 0) throw new Error('unreachable')
          throw new Error('bad WebP')
        },
      }),
    ).rejects.toThrow(/bad WebP.*cache/)
    expect(existsSync(out())).toBe(false)
    // The tile that would not decode is gone from the cache, so the next run fetches it again.
    const left = readdirSync(join(dir, 'cache', '6-32-23', '13'), { recursive: true }).filter((f) =>
      String(f).endsWith('.tile'),
    )
    expect(left).toHaveLength(3)
  })

  it('keeps the previous archive and manifest when a rebuild fails', async () => {
    await world('"v1"').run()
    const bytes = readFileSync(out())
    const manifest = readFileSync(join(dir, 'manifest.json'), 'utf8')
    const next = world('"v2"')
    next.server.faults = (r) =>
      r.range && r.range[1] - r.range[0] + 1 === FAKE_SIZE ** 2 * 4 ? 500 : undefined
    await expect(next.run()).rejects.toThrow(/500/)
    expect(readFileSync(out()).equals(bytes)).toBe(true)
    expect(readFileSync(join(dir, 'manifest.json'), 'utf8')).toBe(manifest)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('builds again when the archive file was deleted', async () => {
    const { run } = world()
    await run()
    rmSync(out())
    const report = await run()
    expect(report.built).toHaveLength(1)
    expect(existsSync(out())).toBe(true)
  })

  it('reports requests, bytes and class share for the archive', async () => {
    const { run } = world()
    const { built } = await run()
    expect(built[0]?.requests).toBeGreaterThan(0)
    expect(built[0]?.downloadedBytes).toBeGreaterThan(0)
    expect(built[0]?.bytes).toBe(statSync(out()).size)
  })

  it('builds a shared archive from the boxes of all regions, whichever region asks', async () => {
    const { run } = world()
    const regions = { first: { bbox: BOX }, second: { bbox: tileBbox(13, 4111, 3021) } }
    await run({ regions, region: 'second' })
    const entry = readManifest(dir).regions['6-32-23']
    expect(entry?.boxes).toEqual([regions.first.bbox, regions.second.bbox])
    expect(entry?.tilesByZoom[13]).toBe(4)
    const again = await run({ regions, region: 'first' })
    expect(again.skipped).toEqual([{ name: '6-32-23', reason: 'unchanged' }])
  })

  it('fails when the archive being built has no file, instead of building from the planet', async () => {
    const { run, server } = world()
    server.files.delete(ARCHIVE_URL)
    await expect(run()).rejects.toThrow(/6-32-23/)
    expect(existsSync(out())).toBe(false)
    expect(readManifest(dir).regions).toEqual({})
  })

  it('refuses to run while another build holds the lock, and names the lock file', async () => {
    const { run } = world()
    writeFileSync(join(dir, 'build.lock'), '1')
    await expect(run()).rejects.toThrow(/build\.lock/)
    expect(existsSync(out())).toBe(false)
    expect(existsSync(join(dir, 'build.lock'))).toBe(true)
  })

  it('releases the lock after a build and after a failed one', async () => {
    const ok = world()
    await ok.run()
    expect(existsSync(join(dir, 'build.lock'))).toBe(false)
    const bad = world('"v2"')
    bad.server.faults = (r) =>
      r.range && r.range[1] - r.range[0] + 1 === FAKE_SIZE ** 2 * 4 ? 500 : undefined
    await expect(bad.run()).rejects.toThrow()
    expect(existsSync(join(dir, 'build.lock'))).toBe(false)
  })

  it('snaps the boxes to the z8 grid, so a z8 tile is built whole', async () => {
    const { run } = world()
    await run({ snapZoom: 8 })
    const entry = readManifest(dir).regions['6-32-23']
    expect(entry?.boxes).toEqual([snapToZp(BOX)])
    // The fake archive has 4 z13 tiles; the rest of the z8 tile is absent, not flat.
    expect(entry?.tilesByZoom[13]).toBe(4)
    expect(entry?.tilesByZoom[8]).toBe(1)
  }, 60_000)

  it('rejects an archive name that is not in the region', async () => {
    const { run } = world()
    await expect(run({ only: '6-1-1' })).rejects.toThrow(/6-1-1/)
  })
})
