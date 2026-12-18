import { describe, expect, it } from 'vitest'
import { countClasses, measureBlock, overpaint, steepArea } from './overpaint'
import { writeClassPng } from './png'
import { reducePyramid } from './reduce'

const SIZE = 4

describe('countClasses', () => {
  it('counts the pixels of each class index', () => {
    expect(countClasses(Uint8Array.from([0, 0, 1, 4, 4, 4, 2]))).toEqual([2, 1, 1, 0, 3])
  })
})

describe('steepArea', () => {
  it('gives the area at each class or steeper, in base pixels', () => {
    // At one level above the base, one pixel covers 4 base pixels.
    expect(steepArea([10, 1, 2, 0, 3], 12, 13)).toEqual([24, 20, 12, 12])
    expect(steepArea([10, 1, 2, 0, 3], 13, 13)).toEqual([6, 5, 3, 3])
  })
})

describe('overpaint', () => {
  it('is the painted area over the base area, per class or steeper', () => {
    // Base: 4 pixels at 45+, 4 more at 30. Level 12: 1 pixel at 45+ (4 base px), 2 at 30 (8).
    expect(overpaint([0, 2, 0, 0, 1], 12, [8, 4, 0, 0, 4], 13)).toEqual([12 / 8, 4 / 4, 4 / 4, 1])
  })

  it('is null for a class the base does not have', () => {
    expect(overpaint([3, 1, 0, 0, 0], 12, [12, 4, 0, 0, 0], 13)).toEqual([1, null, null, null])
  })
})

/** A block at z11 over base z13: 16 base tiles of 4x4 px. */
function syntheticBlock() {
  const base = []
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const indices = new Uint8Array(SIZE * SIZE)
      // One steep pixel per tile on a diagonal line, and one 30-degree pixel in tile 0,0.
      if (x === y) indices[x * SIZE + x] = 4
      if (x === 0 && y === 0) indices[SIZE * SIZE - 1] = 1
      // The south-east tile is absent (sea).
      if (x === 3 && y === 3) continue
      base.push({ z: 13, x: 8 + x, y: 4 + y, indices })
    }
  }
  const parents = reducePyramid(base, 11, SIZE)
  const tiles = new Map<string, Uint8Array>()
  for (const t of [...base, ...parents])
    tiles.set(`${t.z}/${t.x}/${t.y}`, writeClassPng(t.indices, SIZE, SIZE))
  return tiles
}

describe('measureBlock', () => {
  it('counts every stored level of the block and reduces below it', async () => {
    const tiles = syntheticBlock()
    const read = async (z: number, x: number, y: number) => tiles.get(`${z}/${x}/${y}`)
    const levels = await measureBlock(read, { z: 11, x: 2, y: 1 }, { baseZoom: 13, lowest: 10 })

    expect(levels.map((l) => [l.zoom, l.stored, l.tiles])).toEqual([
      [13, true, 15],
      [12, true, 4],
      [11, true, 1],
      [10, false, 0],
    ])
    const base = levels[0]?.counts as number[]
    expect(base[4]).toBe(3)
    expect(base[1]).toBe(1)
    for (const level of levels) {
      const area = steepArea(level.counts, level.zoom, 13)
      // The steepest class never loses area going up.
      expect(area[3]).toBeGreaterThanOrEqual(3)
    }
    // Bytes are those of the stored PNGs; a reduced level has none.
    const bytes13 = [...tiles.entries()]
      .filter(([k]) => k.startsWith('13/'))
      .reduce((s, [, v]) => s + v.length, 0)
    expect(levels[0]?.bytes).toBe(bytes13)
    expect(levels[3]?.bytes).toBeNull()
    // At z10 the block is one quadrant, 2x2 px: two hold the line, the 30 pixel is under a 45.
    expect(levels[3]?.counts).toEqual([2, 0, 0, 0, 2])
  })

  it('fails when a stored level of the block is missing', async () => {
    const tiles = syntheticBlock()
    tiles.delete('11/2/1')
    const read = async (z: number, x: number, y: number) => tiles.get(`${z}/${x}/${y}`)
    await expect(
      measureBlock(read, { z: 11, x: 2, y: 1 }, { baseZoom: 13, lowest: 11 }),
    ).rejects.toThrow('11/2/1')
  })
})
