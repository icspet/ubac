import { zxyToTileId } from 'pmtiles'
import { describe, expect, it, vi } from 'vitest'
import {
  aheadTiles,
  createReliefReadAhead,
  type DirectoryArchive,
  readDirectories,
} from './read-ahead'

/** A root that points at one leaf, which holds the tile. */
function archive(tile: { z: number; x: number; y: number }) {
  const tileId = zxyToTileId(tile.z, tile.x, tile.y)
  const reads: number[] = []
  const root = [{ tileId: 0, offset: 7, length: 9, runLength: 0 }]
  const leaf = [{ tileId, offset: 0, length: 100, runLength: 1 }]
  const fake = {
    source: {},
    cache: {
      getHeader: async () => ({
        rootDirectoryOffset: 127,
        rootDirectoryLength: 50,
        leafDirectoryOffset: 1000,
      }),
      getDirectory: async (_: unknown, offset: number) => {
        reads.push(offset)
        return offset === 127 ? root : leaf
      },
    },
  } as unknown as DirectoryArchive
  return { fake, reads }
}

describe('the tiles a zoom in asks for', () => {
  it('are on the two levels finer than the view, under its centre', () => {
    expect(aheadTiles(0.66, 42.63, 11.6)).toEqual([
      { z: 12, x: 2055, y: 1510 },
      { z: 13, x: 4111, y: 3021 },
    ])
  })

  it('stop at the finest relief there is', () => {
    expect(aheadTiles(0.66, 42.63, 14.2).map((t) => t.z)).toEqual([15])
    expect(aheadTiles(0.66, 42.63, 15.5)).toEqual([])
  })
})

describe('reading ahead', () => {
  it('follows the directories down to the tile and reads nothing else', async () => {
    const tile = { z: 13, x: 4111, y: 3021 }
    const { fake, reads } = archive(tile)
    await readDirectories(fake, tile)
    expect(reads).toEqual([127, 1007])
  })

  const view = { lng: 0.66, lat: 42.63, zoom: 12.4 }

  function start(getHeader: () => Promise<unknown>, saveData = false) {
    const broken = { source: {}, cache: { getHeader } } as unknown as DirectoryArchive
    const deps = {
      saveData: () => saveData,
      open: vi.fn(() => broken),
      missing: vi.fn(),
      failed: vi.fn(),
    }
    return { ...deps, read: createReliefReadAhead(deps) }
  }

  const failing = (message: string) => () => Promise.reject(new Error(message))

  it('reads nothing when the browser asks to save data', () => {
    const { read, open } = start(failing('offline'), true)
    read(view)
    expect(open).not.toHaveBeenCalled()
  })

  it('opens the archive of each level, and reports a failed read', async () => {
    const { read, open, failed, missing } = start(failing('offline'))
    read(view)
    expect(open).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(2))
    expect(missing).not.toHaveBeenCalled()
  })

  it('tells apart an archive that does not exist', async () => {
    const { read, failed, missing } = start(failing('Bad response code: 404'))
    read(view)
    await vi.waitFor(() => expect(missing).toHaveBeenCalledTimes(2))
    expect(failed).not.toHaveBeenCalled()
  })

  it('reads nothing more until the view is over other tiles', () => {
    const { read, open } = start(failing('offline'))
    read(view)
    read(view)
    expect(open).toHaveBeenCalledTimes(2)
    read({ ...view, lng: 1.5 })
    expect(open).toHaveBeenCalledTimes(4)
  })
})
