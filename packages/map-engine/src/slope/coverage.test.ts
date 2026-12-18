import { describe, expect, it, vi } from 'vitest'
import type { ClassTile, CoverageEvent } from './class-source'
import type { TileId } from './core'
import { coverageTiles, createCoverageChecker } from './coverage'

/** Centre of a z13 tile, as [lng, lat]. */
function centreOf(x: number, y: number): [number, number] {
  const n = 2 ** 13
  const lng = ((x + 0.5) / n) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI
  return [lng, lat]
}

const ANETO = centreOf(4110, 3021)
const MALADETA = centreOf(4109, 3021)
const MISSING = centreOf(4110, 3022)

/** A class source that holds the z13 tiles in `present`; `failing` tiles reject. */
function fakeSource(present: string[], failing: string[] = []) {
  const listeners = new Set<(e: CoverageEvent) => void>()
  const getClassTile = vi.fn(async (tile: TileId, signal?: AbortSignal): Promise<ClassTile> => {
    signal?.throwIfAborted()
    const key = `${tile.z}/${tile.x}/${tile.y}`
    if (failing.includes(key)) throw new Error('network')
    const result: ClassTile = present.includes(key)
      ? { coverage: 'data', data: new ArrayBuffer(8) }
      : { coverage: 'no-data' }
    for (const l of listeners) l({ tile, coverage: result.coverage })
    return result
  })
  return {
    getClassTile,
    onCoverage: (l: (e: CoverageEvent) => void) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    emit: (e: CoverageEvent) => {
      for (const l of listeners) l(e)
    },
  }
}

describe('coverageTiles', () => {
  it('maps each point to its z13 tile and drops duplicates', () => {
    expect(coverageTiles([ANETO, ANETO, MALADETA])).toEqual([
      { z: 13, x: 4110, y: 3021 },
      { z: 13, x: 4109, y: 3021 },
    ])
  })

  it('wraps longitude and clamps latitude, so every point names a real tile', () => {
    const [east] = coverageTiles([[ANETO[0] + 360, ANETO[1]]])
    expect(east).toEqual({ z: 13, x: 4110, y: 3021 })
    const [pole] = coverageTiles([[0, 89.9]])
    expect(pole).toEqual({ z: 13, x: 4096, y: 0 })
    const [south] = coverageTiles([[180, -89.9]])
    expect(south).toEqual({ z: 13, x: 0, y: 8191 })
  })
})

describe('createCoverageChecker', () => {
  it('is covered when every point has a tile, even an all-flat one', async () => {
    const source = fakeSource(['13/4110/3021', '13/4109/3021'])
    const check = createCoverageChecker(source)
    expect(await check([ANETO, MALADETA, ANETO])).toBe('covered')
  })

  it('is outside when any one point has no tile', async () => {
    const source = fakeSource(['13/4110/3021', '13/4109/3021'])
    const check = createCoverageChecker(source)
    expect(await check([ANETO, MALADETA, MISSING])).toBe('outside')
  })

  it('reads a failed read as "cannot tell", so it is outside', async () => {
    const source = fakeSource(['13/4110/3021'], ['13/4109/3021'])
    const check = createCoverageChecker(source)
    expect(await check([ANETO, MALADETA])).toBe('outside')
  })

  it('asks again after a failed read, which may have been a passing network error', async () => {
    const source = fakeSource(['13/4110/3021'], ['13/4110/3021'])
    const check = createCoverageChecker(source)
    await check([ANETO])
    await check([ANETO])
    expect(source.getClassTile).toHaveBeenCalledTimes(2)
  })

  it('reads each tile once: coverage of an archive does not change while the page is open', async () => {
    const source = fakeSource(['13/4110/3021'])
    const check = createCoverageChecker(source)
    await check([ANETO, MISSING])
    await check([MISSING, ANETO])
    expect(source.getClassTile).toHaveBeenCalledTimes(2)
  })

  it('reuses what the layer already read, without reading again', async () => {
    const source = fakeSource([])
    const check = createCoverageChecker(source)
    source.emit({ tile: { z: 13, x: 4110, y: 3021 }, coverage: 'data' })
    // A lower-zoom tile says nothing about the z13 tiles under it.
    source.emit({ tile: { z: 12, x: 2055, y: 1511 }, coverage: 'data' })
    expect(await check([ANETO])).toBe('covered')
    expect(await check([MISSING])).toBe('outside')
    expect(source.getClassTile).toHaveBeenCalledTimes(1)
  })

  it('rejects when aborted, so a stale check never sets the message', async () => {
    const source = fakeSource(['13/4110/3021'])
    const check = createCoverageChecker(source)
    const abort = new AbortController()
    abort.abort()
    await expect(check([ANETO], abort.signal)).rejects.toThrow()
  })
})
