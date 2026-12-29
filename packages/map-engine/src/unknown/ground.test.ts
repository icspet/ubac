import { describe, expect, it } from 'vitest'
import type { TileId } from '../slope/core'
import { createGapFinder, gapsInSight, holesOf, inHole, outermost, rectangles } from './ground'

const name = ({ z, x, y }: TileId) => `${z}/${x}/${y}`
const tile = (z: number, x: number, y: number): TileId => ({ z, x, y })
const children = ({ z, x, y }: TileId) =>
  [0, 1, 2, 3].map((i) => tile(z + 1, x * 2 + (i % 2), y * 2 + (i >> 1)))

/** An archive that has the given z13 tiles and, as the real ones, every tile over one of them. */
function archive(z13: readonly TileId[], unreadable: readonly string[] = []) {
  const present = new Set<string>()
  for (const t of z13) {
    for (let z = 13; z >= 8; z--) present.add(name(tile(z, t.x >> (13 - z), t.y >> (13 - z))))
  }
  const asked: string[] = []
  const has = async (t: TileId, signal: AbortSignal) => {
    signal.throwIfAborted()
    asked.push(name(t))
    if (unreadable.includes(name(t))) throw new Error(`Cannot read ${name(t)}`)
    return present.has(name(t))
  }
  return { has, asked }
}

const under = (t: TileId, z: number): TileId[] =>
  t.z === z ? [t] : children(t).flatMap((c) => under(c, z))
const root = tile(10, 500, 370)
const signal = () => new AbortController().signal
const names = (tiles: readonly TileId[]) => tiles.map(name).sort()

describe('createGapFinder', () => {
  it('finds nothing where every z13 tile is there', async () => {
    const find = createGapFinder(archive(under(root, 13)).has)
    expect(await find([root], signal())).toEqual({ missing: [], unread: [] })
  })

  it.each([13, 12, 11, 10])('finds a gap at z%i under a coarse tile that exists', async (z) => {
    const gap = under(root, z)[1] ?? root
    const inGap = (t: TileId) => t.x >> (13 - z) === gap.x && t.y >> (13 - z) === gap.y
    const all = under(root, 13)
    const find = createGapFinder(archive(all.filter((t) => !inGap(t))).has)
    expect(names((await find([root], signal())).missing)).toEqual([name(gap)])
  })

  it('does not ask below a tile that is not there', async () => {
    const { has, asked } = archive([])
    expect(names((await createGapFinder(has)([root], signal())).missing)).toEqual([name(root)])
    expect(asked).toEqual([name(root)])
  })

  it('joins four children that are all missing into the parent', async () => {
    // A tile the archive says it has, with none of its children.
    const has = async (t: TileId) => t.z <= 11
    expect(names((await createGapFinder(has)([root], signal())).missing)).toEqual([name(root)])
  })

  it('looks up z14 and z15 by the z13 tile over them', async () => {
    const at = under(root, 13)[0] as TileId
    const { has, asked } = archive([])
    const find = createGapFinder(has)
    const fine = tile(15, at.x * 4 + 3, at.y * 4 + 3)
    expect((await find([fine], signal())).missing).toEqual([at])
    expect(asked).toEqual([name(at)])
  })

  it('asks nothing below the pyramid, and goes down to it', async () => {
    const { has, asked } = archive([])
    const find = createGapFinder(has)
    const { missing } = await find([tile(7, 62, 46)], signal())
    expect(names(missing)).toEqual(['7/62/46'])
    expect(asked.every((a) => a.startsWith('8/'))).toBe(true)
  })

  it('marks an index that cannot be read as unread, never as covered', async () => {
    const [bad] = children(root) as [TileId]
    const find = createGapFinder(archive(under(root, 13), [name(bad)]).has)
    expect(await find([root], signal())).toEqual({ missing: [], unread: [bad] })
  })

  it('asks again for what could not be read, and only for that', async () => {
    const [bad] = children(root) as [TileId]
    const read = archive(under(root, 13), [name(bad)])
    let down = true
    const find = createGapFinder(async (t, s) => (down ? read.has(t, s) : true))
    await find([root], signal())
    down = false
    expect(await find([root], signal())).toEqual({ missing: [], unread: [] })
  })

  it('does not ask twice for what it knows', async () => {
    const { has, asked } = archive(under(root, 13))
    const find = createGapFinder(has)
    await find([root], signal())
    const count = asked.length
    await find([root], signal())
    expect(asked).toHaveLength(count)
  })

  it('rejects when aborted, and keeps nothing of the answer', async () => {
    const abort = new AbortController()
    let calls = 0
    const find = createGapFinder(async (_, s) => {
      s.throwIfAborted()
      if (++calls === 3) abort.abort()
      return true
    })
    await expect(find([root], abort.signal)).rejects.toThrow()
    expect(await find([root], signal())).toEqual({ missing: [], unread: [] })
    expect(calls).toBeGreaterThan(80)
  })

  it('says what it has found before the whole view is read', async () => {
    const gap = tile(10, 500, 371)
    const rest = [0, 1, 2, 3, 4, 5].map((i) => tile(10, 510 + i, 370))
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const find = createGapFinder(async (t) => {
      if (t.x >> (t.z - 10) >= 510) await held
      return t.x >> (t.z - 10) >= 510
    })
    const said: string[][] = []
    const all = find([gap, ...rest], signal(), ({ missing }) => said.push(names(missing)))
    await expect.poll(() => said).toEqual([[name(gap)]])
    release()
    expect(names((await all).missing)).toEqual([name(gap)])
  })

  it('gives the main thread back between slices', async () => {
    let clock = 0
    let pauses = 0
    const find = createGapFinder(async () => true, {
      now: () => clock++,
      pause: async () => {
        pauses++
      },
    })
    await find([root], signal())
    // 85 questions of one millisecond each, in slices of a few.
    expect(pauses).toBeGreaterThan(20)
  })
})

describe('outermost', () => {
  it('drops the tiles that lie within another, and the repeated ones', () => {
    const [child] = children(root) as [TileId]
    expect(outermost([child, root, root, tile(10, 501, 370)])).toEqual([root, tile(10, 501, 370)])
  })
})

describe('gapsInSight', () => {
  const [a, b, c, d] = children(root) as [TileId, TileId, TileId, TileId]
  /** Whether a tile holds, or lies in, one of those on the screen. */
  const sees =
    (...seen: TileId[]) =>
    (t: TileId) =>
      seen.some((s) => outermost([s, t]).length === 1)

  it('is none where no gap is on the screen', () => {
    expect(gapsInSight([root], [a], sees(b))).toBe('none')
    expect(gapsInSight([root], [], () => true)).toBe('none')
  })

  it('is part where a gap and ground with data are on the screen', () => {
    expect(gapsInSight([root], [a], () => true)).toBe('part')
  })

  it('is all where all that is on the screen is missing', () => {
    expect(gapsInSight([root], [root], () => true)).toBe('all')
    expect(gapsInSight([root], [a, b, c, d], () => true)).toBe('all')
    // What has data is off the screen.
    expect(gapsInSight([root], [a], sees(a))).toBe('all')
  })
})

describe('rectangles', () => {
  it('draws each tile as its square of the world', () => {
    const [feature] = rectangles([tile(1, 0, 0)]).features
    const ring = (feature?.geometry.coordinates as [number, number][][] | undefined)?.[0]
    expect(ring).toHaveLength(5)
    expect(ring?.[0]?.[0]).toBe(-180)
    expect(ring?.[0]?.[1]).toBeCloseTo(85.0511, 3)
    expect(ring?.[2]).toEqual([0, 0])
  })
})

describe('holesOf', () => {
  const [a, b] = children(root) as [TileId, TileId]
  const finder =
    (missing: TileId[], unread: TileId[] = []) =>
    async () => ({ missing, unread })

  it('places the missing parts within the tile', async () => {
    const holes = await holesOf(finder([b]), root, signal())
    expect(holes).toEqual([{ x: 0.5, y: 0, side: 0.5 }])
    expect(inHole(holes, 0.75, 0.25)).toBe(true)
    expect(inHole(holes, 0.25, 0.25)).toBe(false)
  })

  it('rejects where an index could not be read, so that nothing is painted', async () => {
    await expect(holesOf(finder([], [a]), root, signal())).rejects.toThrow('index')
  })
})
