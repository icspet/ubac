import { describe, expect, it } from 'vitest'
import type { TileId } from '../slope/core'
import { forestTile, treeCover } from './cover'

/** A forest tile whose pixel (i, j), -1 to 512, holds the value `of` gives. */
function image(of: (i: number, j: number) => number) {
  const data = new Uint8ClampedArray(514 * 514 * 4)
  for (let j = 0; j < 514; j++) {
    for (let i = 0; i < 514; i++) data[(j * 514 + i) * 4] = of(i - 1, j - 1)
  }
  return { data, width: 514, height: 514 }
}
const [NONE, OPEN, TREES, WATER] = [0, 1, 2, 3]
const far: TileId = { z: 12, x: 2055, y: 1510 }
const near: TileId = { z: 14, x: 8220, y: 6040 }

describe('the forest of a winter tile', () => {
  it('is read from its forest tile, or from the z12 one over it', () => {
    expect(forestTile(far)).toEqual(far)
    expect(forestTile({ z: 9, x: 256, y: 188 })).toEqual({ z: 9, x: 256, y: 188 })
    expect(forestTile({ z: 15, x: 16441, y: 12085 })).toEqual({ z: 12, x: 2055, y: 1510 })
  })

  it.each([far, near])('says how much is trees (z$z)', (tile) => {
    const all = (value: number) =>
      treeCover(
        image(() => value),
        tile,
        512,
      )(200, 300)
    expect(all(TREES)).toBeCloseTo(1, 5)
    expect(all(OPEN)).toBe(0)
    // Water is the basemap's to draw: here it is ground with no trees, and not a gap in the data.
    expect(all(WATER)).toBe(0)
  })

  it('answers nothing where there is no data', () => {
    const cover = treeCover(
      image((i) => (i < 256 ? NONE : OPEN)),
      far,
      512,
    )
    expect(cover(10, 10)).toBeUndefined()
    expect(cover(400, 10)).toBe(0)
  })

  it('takes of the z12 tile the part that the tile covers', () => {
    // Trees in the east half: a z14 tile in the eastern quarter has them all, one in the west none.
    const halves = image((i) => (i < 256 ? OPEN : TREES))
    const x = forestTile(near).x * 4
    expect(treeCover(halves, { ...near, x: x + 3 }, 512)(256, 256)).toBeCloseTo(1, 5)
    expect(treeCover(halves, { ...near, x }, 512)(256, 256)).toBe(0)
  })

  it('does not step from one source pixel to the next up close', () => {
    const cover = treeCover(
      image((i) => (i < 8 ? TREES : OPEN)),
      { ...near, x: 8220 },
      512,
    )
    // At z14 a source pixel is 4 painted ones: the share of trees falls through several values.
    const shares = Array.from({ length: 24 }, (_, x) => cover(20 + x, 100) ?? -1)
    expect(new Set(shares.map((s) => s.toFixed(2))).size).toBeGreaterThan(5)
  })

  it('gives the same cover to the same place of the world', () => {
    const forest = image((i, j) => ((i + j) % 7 < 3 ? TREES : OPEN))
    const once = treeCover(forest, near, 512)
    const again = treeCover(forest, near, 512)
    expect(once(77, 88)).toEqual(again(77, 88))
  })

  it('reads every pixel of the tiles at the sides of its z12 one', () => {
    const forest = image(() => TREES)
    const x = forestTile(near).x * 4
    for (const at of [x, x + 3]) {
      const cover = treeCover(forest, { z: 14, x: at, y: forestTile(near).y * 4 + 3 }, 512)
      for (const p of [0, 511]) expect(cover(p, p)).toBeCloseTo(1, 5)
    }
  })

  it('takes the columns by x and the rows by y', () => {
    // Trees only in the sixteenth of the z12 tile that is 3 across and 1 down.
    const part = image((i, j) => (i >= 384 && j >= 128 && j < 256 ? TREES : OPEN))
    const { x, y } = forestTile(near)
    for (let across = 0; across < 4; across++) {
      for (let down = 0; down < 4; down++) {
        const cover = treeCover(part, { z: 14, x: x * 4 + across, y: y * 4 + down }, 512)
        expect(cover(256, 256), `${across}/${down}`).toBe(across === 3 && down === 1 ? 1 : 0)
      }
    }
  })

  it('reads the source pixel that lies under a painted one', () => {
    const cover = treeCover(
      image((i, j) => (i === 200 && j === 300 ? TREES : OPEN)),
      far,
      512,
    )
    // The weights of three source pixels, seen from the middle of the middle one.
    expect(cover(200, 300)).toBeCloseTo(0.75 * 0.75, 5)
    for (const [x, y] of [
      [199, 300],
      [201, 300],
      [200, 299],
      [200, 301],
    ] as const) {
      expect(cover(x, y), `${x},${y}`).toBeCloseTo(0.125 * 0.75, 5)
    }
  })

  it('meets its neighbour with no seam, through the pixel each holds of the other', () => {
    // A forest given by the source pixel of the world, cut into two tiles side by side.
    const world = (i: number, j: number) => (Math.abs(i * 7 + j * 3) % 11 < 5 ? TREES : OPEN)
    const cut = (x: number) =>
      treeCover(
        image((i, j) => world(x * 512 + i, j)),
        { ...far, x },
        512,
      )
    const smoothed = (i: number, j: number) => {
      const weights = [0.125, 0.75, 0.125]
      let trees = 0
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
          if (world(i + dx - 1, j + dy - 1) === TREES)
            trees += (weights[dx] as number) * (weights[dy] as number)
        }
      }
      return trees
    }
    const [left, right] = [cut(far.x), cut(far.x + 1)]
    const edge = (far.x + 1) * 512
    for (let y = 0; y < 512; y += 7) {
      expect(left(511, y)).toBeCloseTo(smoothed(edge - 1, y), 5)
      expect(right(0, y)).toBeCloseTo(smoothed(edge, y), 5)
    }
  })

  it('refuses a picture that is not a forest tile', () => {
    expect(() =>
      treeCover({ data: new Uint8ClampedArray(4), width: 1, height: 1 }, far, 512),
    ).toThrow('514')
  })
})
