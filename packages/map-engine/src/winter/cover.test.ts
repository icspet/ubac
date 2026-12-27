import { describe, expect, it } from 'vitest'
import type { TileId } from '../slope/core'
import { forestTile, groundCover } from './cover'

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

describe('the ground cover of a winter tile', () => {
  it('is read from its forest tile, or from the z12 one over it', () => {
    expect(forestTile(far)).toEqual(far)
    expect(forestTile({ z: 9, x: 256, y: 188 })).toEqual({ z: 9, x: 256, y: 188 })
    expect(forestTile({ z: 15, x: 16441, y: 12085 })).toEqual({ z: 12, x: 2055, y: 1510 })
  })

  it.each([far, near])('says trees, water or open ground (z$z)', (tile) => {
    const all = (value: number) =>
      groundCover(
        image(() => value),
        tile,
        512,
      )(200, 300)
    expect(all(OPEN)).toEqual({ trees: 0, water: 0 })
    expect(all(TREES)?.trees).toBeCloseTo(1, 5)
    expect(all(TREES)?.water).toBe(0)
    expect(all(WATER)?.water).toBeCloseTo(1, 5)
  })

  it('answers nothing where there is no data', () => {
    const cover = groundCover(
      image((i) => (i < 256 ? NONE : OPEN)),
      far,
      512,
    )
    expect(cover(10, 10)).toBeUndefined()
    expect(cover(400, 10)).toEqual({ trees: 0, water: 0 })
  })

  it('takes of the z12 tile the part that the tile covers', () => {
    // Trees in the east half: a z14 tile in the eastern quarter has them all, one in the west none.
    const halves = image((i) => (i < 256 ? OPEN : TREES))
    const x = forestTile(near).x * 4
    expect(groundCover(halves, { ...near, x: x + 3 }, 512)(256, 256)?.trees).toBeCloseTo(1, 5)
    expect(groundCover(halves, { ...near, x }, 512)(256, 256)?.trees).toBe(0)
  })

  it('does not step from one source pixel to the next up close', () => {
    const cover = groundCover(
      image((i) => (i < 8 ? TREES : OPEN)),
      { ...near, x: 8220 },
      512,
    )
    // At z14 a source pixel is 4 painted ones: the share of trees falls through several values.
    const shares = Array.from({ length: 24 }, (_, x) => cover(20 + x, 100)?.trees ?? -1)
    expect(new Set(shares.map((s) => s.toFixed(2))).size).toBeGreaterThan(5)
  })

  it('gives the same cover to the same place of the world', () => {
    const forest = image((i, j) => ((i + j) % 7 < 3 ? TREES : OPEN))
    const once = groundCover(forest, near, 512)
    const again = groundCover(forest, near, 512)
    expect(once(77, 88)).toEqual(again(77, 88))
  })

  it('reads every pixel of the tiles at the sides of its z12 one', () => {
    const forest = image(() => TREES)
    const x = forestTile(near).x * 4
    for (const at of [x, x + 3]) {
      const cover = groundCover(forest, { z: 14, x: at, y: forestTile(near).y * 4 + 3 }, 512)
      for (const p of [0, 511]) expect(cover(p, p)?.trees).toBeCloseTo(1, 5)
    }
  })

  it('refuses a picture that is not a forest tile', () => {
    expect(() =>
      groundCover({ data: new Uint8ClampedArray(4), width: 1, height: 1 }, far, 512),
    ).toThrow('514')
  })
})
