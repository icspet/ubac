import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CODE_FILES,
  computeCodeHash,
  type Manifest,
  type ManifestEntry,
  readManifest,
  type SourceInfo,
  shouldBuild,
  writeManifest,
} from './manifest'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'manifest-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const source = (name: string, etag: string | null): SourceInfo => ({
  name,
  url: `https://example.test/${name}.pmtiles`,
  etag,
  lastModified: null,
})
const bbox = { west: 0, south: 42, east: 1, north: 43 }
const entry = (over: Partial<ManifestEntry> = {}): ManifestEntry => ({
  file: 'slope-6-32-23.pmtiles',
  sources: [source('6-32-23', '"a"')],
  codeHash: 'code1',
  boxes: [bbox],
  baseZoom: 13,
  pyramidZoom: 8,
  builtAt: '2026-12-18T10:00:00.000Z',
  node: 'v22.0.0',
  bytes: 10,
  tiles: 9,
  tilesByZoom: { 13: 4 },
  classShare: [0.9, 0.1, 0, 0, 0],
  edgeRepeats: 0,
  overscaledTiles: 0,
  ...over,
})
const probeOf = (etags: Record<string, string | null>) => async (url: string) => ({
  found: etags[url] !== null && etags[url] !== undefined,
  etag: etags[url] ?? null,
  lastModified: null,
  size: null,
})
const URL = 'https://example.test/6-32-23.pmtiles'
const base = (over: Record<string, unknown> = {}) => ({
  entry: entry(),
  codeHash: 'code1',
  boxes: [bbox],
  baseZoom: 13,
  pyramidZoom: 8,
  outputExists: true,
  force: false,
  probe: probeOf({ [URL]: '"a"' }),
  ...over,
})

describe('manifest file', () => {
  it('reads an absent file as an empty manifest', () => {
    expect(readManifest(dir)).toEqual({ version: 1, regions: {} })
  })

  it('round trips and leaves no temp file', () => {
    const manifest: Manifest = { version: 1, regions: { '6-32-23': entry() } }
    writeManifest(dir, manifest)
    expect(readManifest(dir)).toEqual(manifest)
    expect(readdirSync(dir)).toEqual(['manifest.json'])
  })

  it('stops on a manifest it cannot read, so it is never silently replaced', () => {
    writeFileSync(join(dir, 'manifest.json'), '{not json')
    expect(() => readManifest(dir)).toThrow(/manifest/i)
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version: 99, regions: {} }))
    expect(() => readManifest(dir)).toThrow(/version/i)
  })

  it('keeps the old manifest when the write fails', () => {
    writeManifest(dir, { version: 1, regions: { a: entry() } })
    // A directory where the temp file goes makes the write fail.
    mkdirSync(join(dir, 'manifest.json.tmp'))
    expect(() => writeManifest(dir, { version: 1, regions: {} })).toThrow()
    expect(Object.keys(readManifest(dir).regions)).toEqual(['a'])
  })
})

describe('code hash', () => {
  it('is stable and changes with any file or constant', () => {
    const files = { 'a.ts': 'one', 'b.ts': 'two' }
    const read = (name: string) => files[name as keyof typeof files] as string
    const h = computeCodeHash(['a.ts', 'b.ts'], read, { zp: 8 })
    expect(computeCodeHash(['a.ts', 'b.ts'], read, { zp: 8 })).toBe(h)
    expect(computeCodeHash(['a.ts', 'b.ts'], read, { zp: 9 })).not.toBe(h)
    expect(computeCodeHash(['a.ts', 'b.ts'], (n) => `${read(n)}!`, { zp: 8 })).not.toBe(h)
    expect(computeCodeHash(['b.ts', 'a.ts'], read, { zp: 8 })).not.toBe(h)
  })

  it('does not change when only the line endings change', () => {
    const lf = computeCodeHash(['a.ts'], () => 'x\ny\n', {})
    const crlf = computeCodeHash(['a.ts'], () => 'x\r\ny\r\n', {})
    expect(crlf).toBe(lf)
  })
})

describe('code files', () => {
  it('lists every module that decides a class or the archive layout, and they exist', () => {
    const names = CODE_FILES.map((f) => f.split('/').pop() as string)
    for (const wanted of [
      'dem-source.ts',
      'dem-reader.ts',
      'regions.ts',
      'image.ts',
      'class-tile.ts',
      'reduce.ts',
      'slope.ts',
    ])
      expect(names).toContain(wanted)
    for (const file of CODE_FILES)
      expect(() =>
        readFileSync(fileURLToPath(new globalThis.URL(file, import.meta.url))),
      ).not.toThrow()
  })
})

describe('shouldBuild', () => {
  it('skips a region whose sources, code and box are unchanged', async () => {
    expect(await shouldBuild(base())).toEqual({ build: false, reason: 'unchanged' })
  })

  it('builds the first time, and when the output file is gone', async () => {
    expect((await shouldBuild(base({ entry: undefined }))).build).toBe(true)
    expect((await shouldBuild(base({ outputExists: false }))).reason).toMatch(/missing/)
  })

  it('builds on --force', async () => {
    expect(await shouldBuild(base({ force: true }))).toEqual({ build: true, reason: 'forced' })
  })

  it('builds when a source ETag changed, and only then', async () => {
    const changed = await shouldBuild(base({ probe: probeOf({ [URL]: '"b"' }) }))
    expect(changed.build).toBe(true)
    expect(changed.reason).toMatch(/6-32-23/)
  })

  it('builds when a source disappeared, or appeared where there was none', async () => {
    expect((await shouldBuild(base({ probe: probeOf({}) }))).build).toBe(true)
    const was404 = entry({ sources: [source('6-32-23', null)] })
    expect((await shouldBuild(base({ entry: was404 }))).build).toBe(true)
  })

  it('builds when the code hash, box or zooms changed', async () => {
    expect((await shouldBuild(base({ codeHash: 'code2' }))).reason).toMatch(/code/)
    expect((await shouldBuild(base({ boxes: [{ ...bbox, east: 2 }] }))).reason).toMatch(/box/)
    expect((await shouldBuild(base({ pyramidZoom: 9 }))).reason).toMatch(/zoom/)
  })

  it('does not rebuild only because the node version differs', async () => {
    const other = entry({ node: 'v24.0.0' })
    expect((await shouldBuild(base({ entry: other }))).build).toBe(false)
  })
})
