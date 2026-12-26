import { describe, expect, it } from 'vitest'
import {
  type HeightGrid,
  SHADE,
  SHADE_REACH_M,
  SUN,
  shadeGrid,
  shadeNested,
  UNKNOWN,
} from './shade'

const SIZE = 121
const CELL = 20
const MIDDLE = 60

function grid(heightAt: (x: number, y: number) => number, size = SIZE, cellM = CELL): HeightGrid {
  const heights = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) heights[y * size + x] = heightAt(x, y)
  }
  return { heights, width: size, height: size, cellM }
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

describe('shadeGrid', () => {
  it('is all sun on flat ground and all shade with the sun down', () => {
    const flat = grid(() => 1000)
    expect(new Set(shadeGrid(flat, { altitude: 10, azimuth: 200 }))).toEqual(new Set([SUN]))
    expect(new Set(shadeGrid(flat, { altitude: 0, azimuth: 200 }))).toEqual(new Set([SHADE]))
  })

  // A thick wall square to the sun: its shadow ends where the ray over its far top edge meets the
  // ground. The wall is made of cells, so its own edge is only known to within one.
  it.each([0, 27, 45, 90, 133, 180, 200, 270, 315, 359])(
    'puts the edge of a shadow where the one worked out by hand is, sun at %i degrees',
    (azimuth) => {
      const wallM = 200
      const altitude = 20
      const lengthM = wallM / Math.tan(radians(altitude))
      const [east, south] = [Math.sin(radians(azimuth)), -Math.cos(radians(azimuth))]
      /** Metres from the wall, positive on the side of the sun. */
      const towardsSun = (x: number, y: number) =>
        ((x - MIDDLE) * east + (y - MIDDLE) * south) * CELL
      const wall = grid((x, y) =>
        towardsSun(x, y) >= 0 && towardsSun(x, y) <= 5 * CELL ? wallM : 0,
      )
      const shade = shadeGrid(wall, { altitude, azimuth })
      let checked = 0
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          // Near the middle, where the wall is whole all the way to the sun.
          if (Math.hypot(x - MIDDLE, y - MIDDLE) > 45) continue
          const behind = -towardsSun(x, y)
          if (Math.abs(behind) <= CELL || Math.abs(behind - lengthM) <= 1.5 * CELL) continue
          // The wall itself, which has the sun on top.
          if (behind < 0 && behind >= -6 * CELL) continue
          checked++
          expect(shade[y * SIZE + x], `${x},${y}`).toBe(
            behind > 0 && behind < lengthM ? SHADE : SUN,
          )
        }
      }
      expect(checked).toBeGreaterThan(3500)
    },
  )

  it('shades a slope that faces away and is steeper than the sun', () => {
    const slope = (degrees: number) => grid((_, y) => y * CELL * Math.tan(radians(degrees)))
    const sun = { altitude: 25, azimuth: 180 }
    expect(shadeGrid(slope(30), sun)[MIDDLE * SIZE + MIDDLE]).toBe(SHADE)
    expect(shadeGrid(slope(20), sun)[MIDDLE * SIZE + MIDDLE]).toBe(SUN)
  })

  it('shades a valley floor that faces the sun, behind a ridge', () => {
    // The floor rises gently to the north, towards the sun in the south, past a ridge.
    const valley = grid((_, y) => (y === 90 ? 600 : (SIZE - y) * 2))
    const shade = shadeGrid(valley, { altitude: 20, azimuth: 180 })
    expect(shade[70 * SIZE + MIDDLE]).toBe(SHADE)
    expect(shade[100 * SIZE + MIDDLE]).toBe(SUN)
  })

  it('agrees with a search point by point on rough ground', () => {
    const rough = (x: number, y: number) =>
      1500 +
      400 * Math.sin(x / 9) * Math.cos(y / 7) +
      250 * Math.sin((x + 2 * y) / 13) +
      60 * Math.sin(x / 2.3 + y / 3.1)
    const ground = grid(rough)
    let differ = 0
    let compared = 0
    for (const azimuth of [118, 181, 233]) {
      for (const altitude of [8, 22]) {
        const shade = shadeGrid(ground, { altitude, azimuth })
        const [east, south] = [Math.sin(radians(azimuth)), -Math.cos(radians(azimuth))]
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            let shaded = false
            for (let d = 0.5; !shaded; d += 0.25) {
              const [px, py] = [x + east * d, y + south * d]
              if (px < 0 || py < 0 || px > SIZE - 1 || py > SIZE - 1) break
              shaded = rough(px, py) > rough(x, y) + d * CELL * Math.tan(radians(altitude))
            }
            compared++
            if (shade[y * SIZE + x] !== (shaded ? SHADE : SUN)) differ++
          }
        }
      }
    }
    expect(differ / compared).toBeLessThan(0.02)
  })

  describe('ground that is not known', () => {
    const sun = { altitude: 30, azimuth: 180 }
    const hole = (cellM: number) =>
      grid((_, y) => (y >= 100 && y < 105 ? Number.NaN : 1000), SIZE, cellM)

    it('never leaves sun behind it, as far as the highest ground could shade', () => {
      const shade = shadeGrid(hole(100), sun)
      // 3,810 m over the ground at 30 degrees: 6.6 km of doubt, which is 66 cells.
      expect(shade[102 * SIZE + MIDDLE]).toBe(UNKNOWN)
      expect(shade[99 * SIZE + MIDDLE]).toBe(UNKNOWN)
      expect(shade[40 * SIZE + MIDDLE]).toBe(UNKNOWN)
      expect(shade[30 * SIZE + MIDDLE]).toBe(SUN)
      expect(shade[110 * SIZE + MIDDLE]).toBe(SUN)
    })

    it('does not count past the reach, however low the sun', () => {
      const low = { altitude: 2, azimuth: 180 }
      const cells = SHADE_REACH_M / 200
      const shade = shadeGrid(
        grid((_, y) => (y >= 115 ? Number.NaN : 0), SIZE, 200),
        low,
      )
      expect(shade[(115 - cells + 2) * SIZE + MIDDLE]).toBe(UNKNOWN)
      expect(shade[(115 - cells - 2) * SIZE + MIDDLE]).toBe(SUN)
    })

    it('still says shade where known ground gives it', () => {
      const ground = hole(20)
      for (let x = 0; x < SIZE; x++) ground.heights[90 * SIZE + x] = 2000
      expect(shadeGrid(ground, sun)[80 * SIZE + MIDDLE]).toBe(SHADE)
    })

    it('stays unknown with the sun down', () => {
      const shade = shadeGrid(hole(20), { altitude: -5, azimuth: 180 })
      expect(shade[102 * SIZE + MIDDLE]).toBe(UNKNOWN)
      expect(shade[60 * SIZE + MIDDLE]).toBe(SHADE)
    })
  })

  describe('with a coarser grid around it', () => {
    const RATIO = 4
    const BIG = 480
    /** Smooth ground, so that what is left to differ is how the shadow is handed over. */
    const ground = (x: number, y: number) =>
      1500 + 700 * Math.sin(x / 60) * Math.cos(y / 45) + 300 * Math.sin((x + 2 * y) / 80)
    const whole = grid(ground, BIG)
    const margin = {
      ...grid((x, y) => ground((x + 0.5) * RATIO - 0.5, (y + 0.5) * RATIO - 0.5), BIG / RATIO),
      cellM: CELL * RATIO,
      scale: RATIO,
      x: 0,
      y: 0,
    }
    const view = { ...grid((x, y) => ground(x + 180, y + 180)), x: 180, y: 180, scale: 1 }
    /** Between the two: half as fine as the view and a little wider. */
    const middle = {
      ...grid((x, y) => ground(140 + 2 * x + 0.5, 140 + 2 * y + 0.5), 100, CELL * 2),
      x: 140,
      y: 140,
      scale: 2,
    }

    it.each([95, 128, 150, 180, 215, 233, 265, 20])(
      'agrees with one fine grid over everything, sun at %i degrees',
      (azimuth) => {
        const sun = { altitude: 12, azimuth }
        // So high that no ground outside the grid, which is not known, can shade it.
        const lifted = <T extends HeightGrid>(low: T): T => ({
          ...low,
          heights: low.heights.map((h) => h + 3600),
        })
        const all = shadeGrid(lifted(whole), sun)
        const [shade] = shadeNested([lifted(view), lifted(margin)], sun) as [Uint8Array]
        const [three, between] = shadeNested(
          [lifted(view), lifted(middle), lifted(margin)],
          sun,
        ) as [Uint8Array, Uint8Array]
        const alone = shadeGrid(lifted(view), sun)
        let differ = 0
        let differAlone = 0
        let differThree = 0
        let differBetween = 0
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const right = all[(y + 180) * BIG + x + 180]
            if (shade[y * SIZE + x] !== right) differ++
            if (alone[y * SIZE + x] !== right) differAlone++
            if (three[y * SIZE + x] !== right) differThree++
          }
        }
        for (let y = 0; y < 100; y++) {
          for (let x = 0; x < 100; x++) {
            if (between[y * 100 + x] !== all[(140 + 2 * y) * BIG + 140 + 2 * x]) differBetween++
          }
        }
        expect(differ / SIZE ** 2).toBeLessThan(0.01)
        expect(differThree / SIZE ** 2).toBeLessThan(0.01)
        expect(differBetween / 100 ** 2).toBeLessThan(0.03)
        // Without the margin the shadows from outside are missing.
        expect(differAlone).toBeGreaterThan(5 * differ)
      },
    )

    it('does not know the far ground beside its edge, on the side of the sun', () => {
      const far = shadeNested([view, margin], { altitude: 12, azimuth: 180 })[1] as Uint8Array
      expect(far[far.length - 60]).toBe(UNKNOWN)
    })

    it('does not call sunny what may be shaded by unknown ground outside', () => {
      const heights = margin.heights.map((h, i) =>
        Math.floor(i / margin.width) >= 80 ? Number.NaN : h,
      )
      const sun = { altitude: 12, azimuth: 180 }
      // A grid in between hands it on.
      for (const inner of [[view], [view, middle]]) {
        const [shade] = shadeNested([...inner, { ...margin, heights }], sun)
        expect(shade).not.toContain(SUN)
        expect(shade).toContain(UNKNOWN)
      }
    })
  })

  it.each([
    { altitude: Number.NaN, azimuth: 180 },
    { altitude: 20, azimuth: Number.NaN },
  ])('refuses a sun that is nowhere, rather than call it all sun', (sun) => {
    const grid = { heights: new Float32Array(4), width: 2, height: 2, cellM: 10 }
    expect(() => shadeGrid(grid, sun)).toThrow('No such place')
  })

  it('refuses heights that do not fill the grid', () => {
    expect(() =>
      shadeGrid(
        { heights: new Float32Array(3), width: 2, height: 2, cellM: 1 },
        { altitude: 1, azimuth: 0 },
      ),
    ).toThrow('expected 4')
  })
})
