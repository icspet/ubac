import type { AddProtocolAction } from 'maplibre-gl'
import type { PMTiles } from 'pmtiles'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAPTERHORN_PLANET } from './sources'

type Read = { url: string; signal: AbortSignal }

const handlers = new Map<string, AddProtocolAction>()
const reads: Read[] = []
const archives: PMTiles[] = []

vi.mock('maplibre-gl', () => ({
  addProtocol: (name: string, action: AddProtocolAction) => handlers.set(name, action),
}))
vi.mock('pmtiles', async (original) => {
  const answer = async ({ url }: { url: string }, abort: AbortController) => {
    reads.push({ url, signal: abort.signal })
    // Longer than a turn, so that two requests overlap.
    await new Promise((resolve) => setTimeout(resolve, 5))
    abort.signal.throwIfAborted()
    return { data: new Uint8Array([1, 2, 3]) }
  }
  return {
    ...(await original<typeof import('pmtiles')>()),
    Protocol: class {
      tile = answer
      tilev4 = answer
      get() {}
      add(archive: PMTiles) {
        archives.push(archive)
      }
    },
  }
})

/** What MapLibre calls for a tile. The style names the sources, so the URL is the style's. */
async function handler(): Promise<AddProtocolAction> {
  const { registerProtocols } = await import('./protocols')
  registerProtocols()
  const action = handlers.get('pmtiles')
  if (!action) throw new Error('pmtiles:// is not registered')
  return action
}
const tile = (url: string) => ({ url, type: 'arrayBuffer' as const })

describe('the pmtiles protocol', () => {
  beforeEach(() => {
    vi.resetModules()
    handlers.clear()
    reads.length = 0
    archives.length = 0
  })

  it('reads an elevation tile once for the terrain and the hillshade', async () => {
    const { baseStyle, HILLSHADE_SOURCE, TERRAIN_SOURCE } = await import('./style')
    const { sources } = baseStyle()
    const urls = [TERRAIN_SOURCE, HILLSHADE_SOURCE].map(
      (id) => `${(sources[id] as { url: string }).url}/12/2055/1510`,
    )
    const action = await handler()
    await Promise.all(urls.map((url) => action(tile(url), new AbortController())))
    expect(reads.map((r) => r.url)).toEqual([`pmtiles://${MAPTERHORN_PLANET}/12/2055/1510`])
  })

  it('stops the read when the only request for the tile is aborted', async () => {
    const action = await handler()
    const abort = new AbortController()
    const pending = action(tile(`pmtiles://${MAPTERHORN_PLANET}/12/1/1`), abort)
    abort.abort()
    await expect(pending).rejects.toThrow(/abort/i)
    expect(reads[0]?.signal.aborted).toBe(true)
  })

  it('gives the map the index that openRelief has started to read', async () => {
    const fetched = vi.fn(async () => new Response(new Uint8Array(32 * 1024), { status: 206 }))
    vi.stubGlobal('fetch', fetched)
    try {
      const { openRelief } = await import('./protocols')
      openRelief()
      await handler()
      const planet = archives.find(({ source }) => source.getKey() === MAPTERHORN_PLANET)
      await planet?.source.getBytes(0, 16384)
      const directory = await planet?.source.getBytes(6790, 11684)
      expect(directory?.data.byteLength).toBe(11684)
      expect(fetched).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('leaves other archives alone', async () => {
    const action = await handler()
    const url = 'pmtiles:///basemap-data/basemap.pmtiles/12/1/1'
    await Promise.all([1, 2].map(() => action(tile(url), new AbortController())))
    expect(reads).toHaveLength(2)
  })
})
