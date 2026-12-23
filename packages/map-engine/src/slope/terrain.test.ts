import { describe, expect, it } from 'vitest'
import type { DecodedImage } from './core'
import { terrarium } from './plane-fixture'
import { imageGrid, readPixel } from './point'
import { slopeDegreesPadded } from './slope'
import { isPendingPixel, type SideImages, tileTerrain } from './terrain'

const SIZE = 16
const CELL = 10

/** A cone whose summit is off centre, so every tile and every edge differs. */
const surface = (x: number, y: number) =>
  Math.round((3000 - 7 * Math.hypot(x - 5.3, y - 9.1)) * 256) / 256

function image(dx: number, dy: number, size = SIZE): DecodedImage {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      data.set([...terrarium(surface(x + dx * size, y + dy * size)), 255], (y * size + x) * 4)
    }
  }
  return { data, width: size, height: size }
}

const sides: SideImages = {
  north: image(0, -1),
  south: image(0, 1),
  west: image(-1, 0),
  east: image(1, 0),
}

/** The same tile cut out of one continuous grid: what the values must be across the borders. */
function continuous() {
  const padded = new Float32Array((SIZE + 2) ** 2)
  for (let y = -1; y <= SIZE; y++) {
    for (let x = -1; x <= SIZE; x++) padded[(y + 1) * (SIZE + 2) + x + 1] = surface(x, y)
  }
  const aspect = new Float32Array(SIZE * SIZE)
  return { slope: slopeDegreesPadded(padded, SIZE, SIZE, CELL, aspect), aspect }
}

const isCorner = (i: number) => [0, SIZE - 1, SIZE * (SIZE - 1), SIZE * SIZE - 1].includes(i)

describe('tileTerrain', () => {
  it('has the values of continuous ground up to the border, given the four side tiles', () => {
    const terrain = tileTerrain(image(0, 0), sides, CELL)
    const expected = continuous()
    expect(terrain.pendingEdges).toEqual({ north: false, south: false, west: false, east: false })
    for (let i = 0; i < SIZE * SIZE; i++) {
      expect(terrain.elevation[i]).toBe(surface(i % SIZE, Math.floor(i / SIZE)))
      // Diagonal tiles are not read, as in the class tiles, so the corners are compared below.
      if (isCorner(i)) continue
      expect(terrain.slope[i]).toBe(expected.slope[i])
      expect(terrain.aspect[i]).toBe(expected.aspect[i])
    }
  })

  it('gives every pixel, corners too, the values of the point readout', () => {
    const centre = image(0, 0)
    const terrain = tileTerrain(centre, sides, CELL)
    const grids = {
      north: imageGrid(sides.north as DecodedImage),
      south: imageGrid(sides.south as DecodedImage),
      west: imageGrid(sides.west as DecodedImage),
      east: imageGrid(sides.east as DecodedImage),
    }
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const reading = readPixel(imageGrid(centre), grids, x, y, CELL)
        const i = y * SIZE + x
        expect({
          elevation: terrain.elevation[i],
          slope: terrain.slope[i],
          aspect: terrain.aspect[i],
        }).toEqual(reading)
      }
    }
  })

  it.each([
    ['north', (_x: number, y: number) => y === 0],
    ['south', (_x: number, y: number) => y === SIZE - 1],
    ['west', (x: number) => x === 0],
    ['east', (x: number) => x === SIZE - 1],
  ] as const)('says the %s edge is not known yet without that tile', (side, onEdge) => {
    const full = tileTerrain(image(0, 0), sides, CELL)
    const terrain = tileTerrain(image(0, 0), { ...sides, [side]: undefined }, CELL)
    expect(Object.entries(terrain.pendingEdges).filter(([, pending]) => pending)).toEqual([
      [side, true],
    ])
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        expect(isPendingPixel(terrain, x, y)).toBe(onEdge(x, y))
        // Every pixel not flagged already has its final value.
        if (!onEdge(x, y)) expect(terrain.slope[y * SIZE + x]).toBe(full.slope[y * SIZE + x])
      }
    }
  })

  it('counts a neighbour of another size as missing', () => {
    const terrain = tileTerrain(image(0, 0), { ...sides, east: image(1, 0, 8) }, CELL)
    expect(terrain.pendingEdges.east).toBe(true)
  })

  it('refuses a tile that is not square', () => {
    const tile = { data: new Uint8ClampedArray(2 * 3 * 4), width: 2, height: 3 }
    expect(() => tileTerrain(tile, {}, CELL)).toThrow('2x3')
  })
})
