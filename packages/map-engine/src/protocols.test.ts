import type { AddProtocolAction } from 'maplibre-gl'
import type { PMTiles } from 'pmtiles'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAPTERHORN_BASE, MAPTERHORN_PLANET } from './sources'

type Read = { url: string; signal: AbortSignal }

const handlers = new Map<string, AddProtocolAction>()
const reads: Read[] = []
const archives: PMTiles[] = []
/** What the header of an archive fails with, when it does. */
let headerError: Error | undefined
/** The start of a WebP, as the elevation tiles are. */
const IMAGE = 'RIFF\0\0\0\0WEBP'
/** What a tile is answered with. */
let content = IMAGE

vi.mock('maplibre-gl', () => ({
  addProtocol: (name: string, action: AddProtocolAction) => handlers.set(name, action),
}))
vi.mock('pmtiles', async (original) => {
  const real = await original<typeof import('pmtiles')>()
  const answer = async (url: string, signal: AbortSignal) => {
    reads.push({ url, signal })
    // Longer than a turn, so that two requests overlap.
    await new Promise((resolve) => setTimeout(resolve, 5))
    signal.throwIfAborted()
    return { data: Uint8Array.from(content, (c) => c.charCodeAt(0)).buffer }
  }
  class FakeArchive {
    source: import('pmtiles').Source
    constructor(source: string | import('pmtiles').Source) {
      this.source = typeof source === 'string' ? new real.FetchSource(source) : source
    }
    getHeader = async () => ({})
    cache = {
      getHeader: async () => {
        reads.push({ url: `header ${this.source.getKey()}`, signal: new AbortController().signal })
        if (headerError) throw headerError
        return { rootDirectoryOffset: 127, rootDirectoryLength: 1, leafDirectoryOffset: 0 }
      },
      getDirectory: async () => [],
    }
    getZxy = (z: number, x: number, y: number, signal: AbortSignal) =>
      answer(`${this.source.getKey()} ${z} ${x} ${y}`, signal)
  }
  const protocolTile = async ({ url }: { url: string }, abort: AbortController) =>
    answer(url, abort.signal)
  return {
    ...real,
    PMTiles: FakeArchive,
    Protocol: class {
      tile = protocolTile
      get = (url: string) => archives.findLast((a) => a.source.getKey() === url)
      add(archive: PMTiles) {
        archives.push(archive)
      }
    },
  }
})

async function handler(name: string): Promise<AddProtocolAction> {
  const { registerProtocols } = await import('./protocols')
  registerProtocols()
  const action = handlers.get(name)
  if (!action) throw new Error(`${name}:// is not registered`)
  return action
}
const tile = (url: string) => ({ url, type: 'arrayBuffer' as const })
const relief = 'ubac-relief://12/2055/1510'

describe('the protocols', () => {
  beforeEach(() => {
    vi.resetModules()
    handlers.clear()
    reads.length = 0
    archives.length = 0
    headerError = undefined
    content = IMAGE
  })

  /** Zoom 12: both levels read ahead are in the regional archive. */
  const resting = { lng: 0.66, lat: 42.63, zoom: 12 }
  const regional = `${MAPTERHORN_BASE}6-32-23.pmtiles`
  const headers = () => reads.filter((r) => r.url === `header ${regional}`).length
  const instances = () => archives.filter((a) => a.source.getKey() === regional).length

  it('notes a region with no archive, and does not ask for it again', async () => {
    headerError = new Error('Bad response code: 404')
    const { readAheadRelief } = await import('./protocols')
    readAheadRelief(resting)
    await new Promise((resolve) => setTimeout(resolve, 1))
    expect(headers()).toBe(2)
    // Over other tiles of the same region.
    readAheadRelief({ ...resting, lng: 0.9 })
    await new Promise((resolve) => setTimeout(resolve, 1))
    expect(headers()).toBe(2)
    expect(instances()).toBe(1)
  })

  it('says that reading ahead failed, and keeps the archive for the map to read', async () => {
    headerError = new Error('offline')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { readAheadRelief } = await import('./protocols')
    readAheadRelief(resting)
    await new Promise((resolve) => setTimeout(resolve, 1))
    expect(instances()).toBe(1)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('reads an elevation tile once for the terrain and the hillshade', async () => {
    const action = await handler('ubac-relief')
    await Promise.all([1, 2].map(() => action(tile(relief), new AbortController())))
    expect(reads.map((r) => r.url)).toEqual([`${MAPTERHORN_PLANET} 12 2055 1510`])
  })

  it.each([IMAGE, '\x89PNG\r\n'])(
    'does not keep a tile that is not an image: %j',
    async (image) => {
      const action = await handler('ubac-relief')
      content = '<html>Sign in to this network</html>'
      await expect(action(tile(relief), new AbortController())).rejects.toThrow(/not an elevation/i)
      content = image
      const { data } = await action(tile(relief), new AbortController())
      expect(String.fromCharCode(...new Uint8Array(data as ArrayBuffer))).toBe(image)
      expect(reads).toHaveLength(2)
    },
  )

  it('stops the read when the only request for the tile is aborted', async () => {
    const action = await handler('ubac-relief')
    const abort = new AbortController()
    const pending = action(tile(relief), abort)
    await new Promise((resolve) => setTimeout(resolve, 1))
    abort.abort()
    await expect(pending).rejects.toThrow(/abort/i)
    expect(reads[0]?.signal.aborted).toBe(true)
  })

  it('gives the map the index that openRelief has started to read', async () => {
    const head = new Uint8Array(32 * 1024)
    // As every archive begins.
    head.set([0x50, 0x4d])
    const fetched = vi.fn(async () => new Response(head, { status: 206 }))
    vi.stubGlobal('fetch', fetched)
    try {
      const { openRelief } = await import('./protocols')
      openRelief()
      await handler('pmtiles')
      const planet = archives.find(({ source }) => source.getKey() === MAPTERHORN_PLANET)
      await planet?.source.getBytes(0, 16384)
      const directory = await planet?.source.getBytes(6790, 11684)
      expect(directory?.data.byteLength).toBe(11684)
      expect(fetched).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reads the elevation from the address openRelief is given', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array(32 * 1024), { status: 206 })),
    )
    try {
      const { browserPointReader, openRelief } = await import('./protocols')
      // As the app does: the readout's module asks for its reader before the address is known.
      browserPointReader()
      openRelief('https://copy.test/dem/')
      const action = await handler('ubac-relief')
      await action(tile(relief), new AbortController())
      expect(reads[0]?.url).toBe('https://copy.test/dem/planet.pmtiles 12 2055 1510')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('notes the slope that shows its classes because its elevation was not read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { isStandIn } = await import('./reveal/stand-ins')
    const url = 'ubac-slope://14/8220/6040'
    const action = await handler('ubac-slope')
    content = 'no image'
    // These bytes are no image: neither the elevation nor the classes can be drawn here.
    await Promise.resolve(action(tile(url), new AbortController())).catch(() => {})
    expect(warn).toHaveBeenCalled()
    expect(isStandIn(url, {})).toBe(true)
    warn.mockRestore()
  })

  it('leaves other archives alone', async () => {
    const action = await handler('pmtiles')
    const url = 'pmtiles:///basemap-data/basemap.pmtiles/12/1/1'
    await Promise.all([1, 2].map(() => action(tile(url), new AbortController())))
    expect(reads).toHaveLength(2)
  })
})
