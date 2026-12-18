import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCachedArchive } from './cached-archive'
import { type FakeEntry, fakeArchive, fakeDemBytes, fakeServer } from './fake-server'
import { createHttp } from './http'

const URL = 'https://example.test/6-1-1.pmtiles'
const tiles = () => [
  { z: 13, x: 10, y: 10, data: fakeDemBytes(() => 1) },
  { z: 13, x: 11, y: 10, data: fakeDemBytes(() => 2) },
]
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cached-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function setup(etag = '"v1"', files?: Map<string, FakeEntry>) {
  const server = fakeServer(files ?? new Map([[URL, { bytes: fakeArchive(tiles()), etag }]]))
  const http = createHttp({ fetch: server.fetch, sleep: async () => {}, baseDelayMs: 1 })
  const open = () => createCachedArchive({ name: '6-1-1', url: URL, cacheDir: dir, http })
  return { server, http, open }
}
const gets = (server: ReturnType<typeof fakeServer>) =>
  server.log.filter((r) => r.method === 'GET').length

describe('cached archive', () => {
  it('reads a tile by range request and writes it to disk', async () => {
    const { server, open } = setup()
    const archive = open()
    const tile = await archive.getZxy(13, 10, 10)
    expect(tile?.byteLength).toBe(8 * 8 * 4)
    expect(gets(server)).toBeGreaterThan(0)
    expect(existsSync(join(dir, '6-1-1', '13', '10', '10.tile'))).toBe(true)
    expect(archive.info()).toMatchObject({ name: '6-1-1', url: URL, etag: '"v1"' })
  })

  it('reads a tile from disk the second time, even in a new run, with no GET', async () => {
    const { server, open } = setup()
    await open().getZxy(13, 10, 10)
    const before = gets(server)
    const again = open()
    const tile = await again.getZxy(13, 10, 10)
    expect(tile?.byteLength).toBe(8 * 8 * 4)
    expect(await again.getHeader()).toBeUndefined()
    expect(gets(server)).toBe(before)
  })

  it('remembers on disk that a tile is absent', async () => {
    const { server, open } = setup()
    expect(await open().getZxy(13, 99, 99)).toBeUndefined()
    expect(existsSync(join(dir, '6-1-1', '13', '99', '99.none'))).toBe(true)
    const before = gets(server)
    expect(await open().getZxy(13, 99, 99)).toBeUndefined()
    expect(gets(server)).toBe(before)
  })

  it('throws away the cache of an archive whose ETag changed', async () => {
    const first = setup('"v1"')
    await first.open().getZxy(13, 10, 10)
    const second = setup('"v2"')
    const archive = second.open()
    await archive.getZxy(13, 11, 10)
    expect(existsSync(join(dir, '6-1-1', '13', '10', '10.tile'))).toBe(false)
    expect(readdirSync(join(dir, '6-1-1', '13', '11'))).toEqual(['10.tile'])
    expect(archive.info()?.etag).toBe('"v2"')
    await archive.getZxy(13, 10, 10)
    expect(gets(second.server)).toBeGreaterThan(0)
  })

  it('reports an archive with a 404 as absent: header throws the PMTiles 404, no tiles', async () => {
    const { open } = setup('"v1"', new Map())
    const archive = open()
    await expect(archive.getHeader()).rejects.toThrow(/^Bad response code: 404$/)
    expect(await archive.getZxy(13, 10, 10)).toBeUndefined()
    expect(archive.info()).toMatchObject({ etag: null })
  })

  it('fails when the archive changes in the middle of a run', async () => {
    const { server, open } = setup()
    const archive = open()
    await archive.getZxy(13, 10, 10)
    server.files.set(URL, { bytes: fakeArchive(tiles()), etag: '"v2"' })
    await expect(archive.getZxy(13, 11, 10)).rejects.toThrow(/changed/)
  })

  it('does not cache a tile it failed to read', async () => {
    const { server, open } = setup()
    // Tile bytes are the only 256-byte reads (8 x 8 x 4); the header and directories differ.
    server.faults = (r) => (r.range && r.range[1] - r.range[0] + 1 === 256 ? 503 : undefined)
    const archive = open()
    await expect(archive.getZxy(13, 10, 10)).rejects.toThrow(/503/)
    expect(existsSync(join(dir, '6-1-1', '13', '10', '10.tile'))).toBe(false)
    expect(existsSync(join(dir, '6-1-1', '13', '10', '10.none'))).toBe(false)
  })

  it('does not trust an archive that has no ETag', async () => {
    const { server, open } = setup('')
    server.files.set(URL, { bytes: fakeArchive(tiles()), etag: '' })
    await expect(open().getZxy(13, 10, 10)).rejects.toThrow(/ETag/)
  })
})
