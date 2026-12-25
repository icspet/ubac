import { describe, expect, it } from 'vitest'
import { buildNetwork, JOIN_M, type Line, type Network } from './network'

/** Whether one end of a line can be walked to from another, along paths and joins. */
function connected(network: Network, from: [number, number], to: [number, number]): boolean {
  const node = ([x, y]: [number, number]) =>
    network.points.findIndex((p) => p[0] === x && p[1] === y)
  const seen = new Set([node(from)])
  for (const at of seen) for (const next of network.neighbours[at] ?? []) seen.add(next)
  return seen.has(node(to))
}

const main: Line = [
  [0, 0],
  [100, 0],
]

describe('buildNetwork', () => {
  it('connects two paths that share a point', () => {
    const network = buildNetwork([
      [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
      [
        [50, 0],
        [50, 80],
      ],
    ])
    expect(network.points).toHaveLength(4)
    expect(connected(network, [0, 0], [50, 80])).toBe(true)
  })

  it('joins a loose end to the path it stops short of', () => {
    const network = buildNetwork([
      main,
      [
        [40, JOIN_M - 1],
        [40, 90],
      ],
    ])
    expect(connected(network, [0, 0], [40, 90])).toBe(true)
    // The path is split where the end reaches it, and the join is not a path.
    expect(network.points).toContainEqual([40, 0])
    expect(network.paths).toHaveLength(3)
  })

  it('joins an end that lies on a path with no point there', () => {
    const network = buildNetwork([
      main,
      [
        [40, 0],
        [40, 90],
      ],
    ])
    expect(connected(network, [0, 0], [40, 90])).toBe(true)
  })

  it('leaves an end farther than the limit', () => {
    const network = buildNetwork([
      main,
      [
        [40, JOIN_M + 1],
        [40, 90],
      ],
    ])
    expect(connected(network, [0, 0], [40, 90])).toBe(false)
  })

  it('does not join two paths that cross with no point of their own, as over a bridge', () => {
    const network = buildNetwork([
      main,
      [
        [50, -60],
        [50, 60],
      ],
    ])
    expect(connected(network, [0, 0], [50, 60])).toBe(false)
  })

  it('joins an end whose own last stretch is shorter than the limit', () => {
    const network = buildNetwork([
      main,
      [
        [40, 90],
        [40, 8],
        [40, 6],
        [40, 4],
      ],
    ])
    expect(connected(network, [0, 0], [40, 90])).toBe(true)
  })

  it('joins two ends with a gap between them', () => {
    const network = buildNetwork([
      main,
      [
        [105, 0],
        [200, 0],
      ],
    ])
    expect(connected(network, [0, 0], [200, 0])).toBe(true)
  })
})
