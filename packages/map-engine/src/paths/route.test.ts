import { describe, expect, it } from 'vitest'
import { buildNetwork, type Line, type Point } from './network'
import { findPath, MAX_STRAIGHT_M, SNAP_CAP_M, SNAP_M, SNAP_PX, snapReach } from './route'

const network = (...lines: Line[]) => buildNetwork(lines)
/** A path along the x axis with a corner up at 100. */
const corner: Line = [
  [0, 0],
  [100, 0],
  [100, 100],
]

describe('findPath', () => {
  it('goes from the tapped point to the path, along it and to the second point', () => {
    expect(findPath(network(corner), [10, 5], [95, 90])).toEqual({
      ok: true,
      points: [
        [10, 5],
        [10, 0],
        [100, 0],
        [100, 90],
        [95, 90],
      ],
      pathM: 180,
      leads: [5, 5],
    })
  })

  it('follows one stretch between two points on it, either way', () => {
    const there = findPath(network(corner), [20, 0], [70, 0])
    expect(there).toMatchObject({ ok: true, pathM: 50 })
    expect(findPath(network(corner), [70, 0], [20, 0])).toMatchObject({ ok: true, pathM: 50 })
  })

  it('takes the shortest of two ways', () => {
    const ways = network(
      [
        [0, 0],
        [0, 100],
        [100, 100],
        [100, 0],
      ],
      [
        [0, 0],
        [50, -20],
        [100, 0],
      ],
    )
    const found = findPath(ways, [0, 0], [100, 0])
    expect(found.ok && found.points).toContainEqual([50, -20])
  })

  it('says there is no path near either point', () => {
    const no = { ok: false, reason: 'no-path' }
    expect(findPath(network(corner), [10, SNAP_M + 1], [90, 0])).toEqual(no)
    expect(findPath(network(corner), [10, 0], [50, 50])).toEqual(no)
    expect(findPath(network(), [0, 0], [1, 1])).toEqual(no)
  })

  it('looks as far as each point reaches', () => {
    const off: Point = [50, -200]
    expect(findPath(network(corner), off, [100, 90], [250, SNAP_M])).toMatchObject({ ok: true })
    expect(findPath(network(corner), [100, 90], off, [250, SNAP_M])).toMatchObject({ ok: false })
  })

  describe('with points far from the path', () => {
    const path = network([
      [0, 0],
      [1000, 0],
    ])
    const far = [300, 300] as const

    it('has no path between two points on either side of one', () => {
      expect(findPath(path, [500, 250], [500, -250], far)).toEqual({ ok: false, reason: 'no-path' })
    })

    it('counts the way to the path and back in the detour', () => {
      expect(findPath(path, [500, 250], [505, 250], far)).toMatchObject({
        ok: false,
        reason: 'detour',
      })
    })

    it('says how far each point is from it', () => {
      expect(findPath(path, [100, 250], [900, 10], far)).toMatchObject({
        ok: true,
        pathM: 800,
        leads: [250, 10],
      })
    })
  })

  it('reaches the larger of its metres and the pixels of a finger, up to the cap', () => {
    expect(SNAP_PX).toBe(24)
    expect(snapReach(2)).toBe(SNAP_M)
    expect(snapReach(120)).toBe(120)
    expect(snapReach(5000)).toBe(SNAP_CAP_M)
  })

  it('says two paths that do not touch are not connected', () => {
    const apart = network(corner, [
      [0, 60],
      [60, 60],
    ])
    expect(findPath(apart, [10, 0], [10, 60])).toEqual({ ok: false, reason: 'not-connected' })
  })

  describe('with a scrap of path that joins nothing', () => {
    const scrap: Line = [
      [40, 10],
      [60, 10],
    ]

    it('takes the path beside it that goes to the other point', () => {
      const found = findPath(network(corner, scrap), [50, 12], [100, 90])
      expect(found).toEqual({
        ok: true,
        points: [
          [50, 12],
          [50, 0],
          [100, 0],
          [100, 90],
        ],
        pathM: 140,
        leads: [12, 0],
        nearer: true,
      })
      expect(findPath(network(corner, scrap), [100, 90], [50, 12])).toMatchObject({
        ok: true,
        leads: [0, 12],
      })
    })

    it('follows it when both points are on it', () => {
      const found = findPath(network(corner, scrap), [42, 10], [58, 10])
      expect(found).toMatchObject({ ok: true, pathM: 16, leads: [0, 0] })
      expect(found).not.toHaveProperty('nearer')
    })

    it('leaves out a scrap that both points meet at the same place', () => {
      const path: Line = [
        [20, 0],
        [80, 0],
      ]
      const between: Line = [
        [50, 20],
        [50, 30],
      ]
      expect(findPath(network(path, between), [20, 35], [80, 35], [40, 50])).toMatchObject({
        ok: true,
        pathM: 60,
        leads: [35, 35],
      })
    })

    it('knows that a loose end is joined to the path beside it', () => {
      const joined = network(
        [
          [0, 0],
          [100, 0],
        ],
        [
          [50, 5],
          [50, 60],
        ],
      )
      expect(findPath(joined, [10, 0], [50, 50])).toMatchObject({ ok: true })
    })

    it('does not reach farther than the point does', () => {
      const off: Line = [
        [40, 40],
        [60, 40],
      ]
      expect(findPath(network(corner, off), [50, 42], [100, 90])).toEqual({
        ok: false,
        reason: 'not-connected',
      })
    })
  })

  it('says the points are too far apart', () => {
    const long = network([
      [0, 0],
      [MAX_STRAIGHT_M + 100, 0],
    ])
    expect(findPath(long, [0, 0], [MAX_STRAIGHT_M + 1, 0])).toEqual({
      ok: false,
      reason: 'too-far',
    })
  })

  it('says a way over four times the straight distance is too long a detour', () => {
    const horseshoe = network([
      [0, 0],
      [500, 0],
      [500, 100],
      [0, 100],
    ])
    expect(findPath(horseshoe, [0, 0], [0, 100])).toEqual({
      ok: false,
      reason: 'detour',
      pathM: 1100,
    })
  })
})
