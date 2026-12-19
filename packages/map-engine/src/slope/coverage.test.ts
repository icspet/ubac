import { describe, expect, it, vi } from 'vitest'
import type { CoverageEvent, SlopeCoverage } from './class-source'
import { createClassSource } from './class-source'
import type { TileId } from './core'
import { coverageTiles, createCoverageChecker, viewSamplePoints } from './coverage'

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
  const hasClassTile = vi.fn(async (tile: TileId, signal?: AbortSignal): Promise<SlopeCoverage> => {
    signal?.throwIfAborted()
    const key = `${tile.z}/${tile.x}/${tile.y}`
    if (failing.includes(key)) throw new Error('network')
    const result: SlopeCoverage = present.includes(key) ? 'data' : 'no-data'
    for (const l of listeners) l({ tile, coverage: result })
    return result
  })
  return {
    hasClassTile,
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

describe('viewSamplePoints', () => {
  const W = 1000
  const H = 800
  const MARGIN = 3
  const has = (pts: readonly (readonly [number, number])[], x: number, y: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < 1e-6 && Math.abs(py - y) < 1e-6)

  it('samples the centre, the corners, the edge midpoints and three points along the top', () => {
    const pts = viewSamplePoints(W, H, 0, 36.87)
    expect(has(pts, W / 2, H / 2)).toBe(true)
    for (const x of [0, W]) for (const y of [MARGIN, H]) expect(has(pts, x, y)).toBe(true)
    expect(has(pts, W / 2, H)).toBe(true)
    expect(has(pts, 0, (MARGIN + H) / 2)).toBe(true)
    expect(has(pts, W, (MARGIN + H) / 2)).toBe(true)
    for (const x of [W / 4, W / 2, (3 * W) / 4]) expect(has(pts, x, MARGIN)).toBe(true)
    expect(pts).toHaveLength(11)
  })

  it('keeps the top row below the horizon when the sky shows, as MapLibre getBounds does', () => {
    // Camera distance 1.5 H at 36.87 degrees; horizon above centre = 1.5 H * 0.85 * tan(10 degrees).
    const horizon = 1.5 * H * 0.85 * Math.tan((10 * Math.PI) / 180)
    const top = H / 2 - horizon + MARGIN
    expect(top).toBeGreaterThan(MARGIN)
    const pts = viewSamplePoints(W, H, 80, 36.87)
    expect(Math.min(...pts.map(([, y]) => y))).toBeCloseTo(top, 1)
  })

  it('uses the whole screen when there is no sky', () => {
    const pts = viewSamplePoints(W, H, 60, 36.87)
    expect(Math.min(...pts.map(([, y]) => y))).toBe(MARGIN)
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
    expect(source.hasClassTile).toHaveBeenCalledTimes(2)
  })

  it('reads each tile once: coverage of an archive does not change while the page is open', async () => {
    const source = fakeSource(['13/4110/3021'])
    const check = createCoverageChecker(source)
    await check([ANETO, MISSING])
    await check([MISSING, ANETO])
    expect(source.hasClassTile).toHaveBeenCalledTimes(2)
  })

  it('reuses what the layer already read, without reading again', async () => {
    const source = fakeSource([])
    const check = createCoverageChecker(source)
    source.emit({ tile: { z: 13, x: 4110, y: 3021 }, coverage: 'data' })
    // A lower-zoom tile says nothing about the z13 tiles under it.
    source.emit({ tile: { z: 12, x: 2055, y: 1511 }, coverage: 'data' })
    expect(await check([ANETO])).toBe('covered')
    expect(await check([MISSING])).toBe('outside')
    expect(source.hasClassTile).toHaveBeenCalledTimes(1)
  })

  it('rejects when aborted, so a stale check never sets the message', async () => {
    const source = fakeSource(['13/4110/3021'])
    const check = createCoverageChecker(source)
    const abort = new AbortController()
    abort.abort()
    await expect(check([ANETO], abort.signal)).rejects.toThrow()
  })

  it('stays outside when the layer failed to read a tile the check can read, until the layer loads it', async () => {
    const source = fakeSource(['13/4110/3021'])
    const check = createCoverageChecker(source)
    expect(await check([ANETO])).toBe('covered')
    source.emit({ tile: { z: 13, x: 4110, y: 3021 }, coverage: 'error' })
    expect(await check([ANETO])).toBe('outside')
    source.emit({ tile: { z: 13, x: 4110, y: 3021 }, coverage: 'data' })
    expect(await check([ANETO])).toBe('covered')
  })

  it('does not read a tile again while the failure of the layer stands', async () => {
    const source = fakeSource(['13/4110/3021'])
    const check = createCoverageChecker(source)
    source.emit({ tile: { z: 13, x: 4110, y: 3021 }, coverage: 'error' })
    expect(await check([ANETO])).toBe('outside')
    expect(source.hasClassTile).not.toHaveBeenCalled()
  })
})

describe('a directory lookup racing a failed layer read', () => {
  it('does not clear the failure: the view stays outside while the tile is blank', async () => {
    const gate = () => {
      let open: () => void = () => {}
      const promise = new Promise<void>((resolve) => {
        open = resolve
      })
      return { promise, resolve: open }
    }
    const lookupGate = gate()
    const readGate = gate()
    const archive = {
      getHeader: vi.fn(async () => ({})),
      getZxy: vi.fn(async () => {
        await readGate.promise
        throw new Error('network')
      }),
      hasZxy: vi.fn(async () => {
        await lookupGate.promise
        return true
      }),
    }
    const source = createClassSource({ baseUrl: '/slope-data/', openArchive: () => archive })
    const check = createCoverageChecker(source)
    // 1. The coverage lookup starts.
    const checking = check([ANETO])
    await vi.waitFor(() => expect(archive.hasZxy).toHaveBeenCalled())
    // 2. The layer starts its own read of the same tile: `getClassTile` does not see lookups.
    const loading = source.load('ubac-slope://13/4110/3021').catch(() => 'failed')
    await vi.waitFor(() => expect(archive.getZxy).toHaveBeenCalled())
    // 3. The layer read fails and the tile is blank for good.
    readGate.resolve()
    expect(await loading).toBe('failed')
    // 4. The lookup resolves with data.
    lookupGate.resolve()
    expect(await checking).toBe('outside')
    expect(await check([ANETO])).toBe('outside')
  })
})
