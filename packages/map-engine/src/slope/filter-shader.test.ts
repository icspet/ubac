import { blau, grafit, risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { filterUniforms, HATCH } from './filter-shader'
import { ASPECT_MIN_SLOPE } from './slope'

describe('filterUniforms', () => {
  const limit = (degrees: number, cell: number) =>
    (Math.tan((degrees * Math.PI) / 180) * 8 * cell * 256) ** 2

  it('takes every threshold from the filter and the shared constants', () => {
    const u = filterUniforms(
      { sectors: ['N', 'NE'], slopeMin: 30, slopeMax: 45, elevationMin: 2200 },
      7,
    )
    expect(u.slopeMin2).toBe(limit(30, 7))
    expect(u.slopeMax2).toBe(limit(45, 7))
    expect(u.aspectMin2).toBe(limit(ASPECT_MIN_SLOPE, 7))
    expect(u.sectors).toBe(0b11)
    expect(u.elevationMin).toBe((2200 + 32768) * 256)
    expect(u.elevationMax).toBe(-1)
  })

  it('leaves a condition that is not set out', () => {
    const u = filterUniforms({ sectors: [] }, 7)
    expect([u.slopeMin2, u.slopeMax2, u.sectors, u.elevationMin, u.elevationMax]).toEqual([
      -1, -1, 0, -1, -1,
    ])
  })
})

type Rgb = [number, number, number]
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb
const over = ({ colour, alpha }: { colour: string; alpha: number }, ground: string): Rgb =>
  rgb(colour).map((v, i) => v * alpha + (rgb(ground)[i] as number) * (1 - alpha)) as Rgb

/** Hue in degrees and how far from grey, 0 to 255. */
function hue([r, g, b]: Rgb) {
  const max = Math.max(r, g, b)
  const chroma = max - Math.min(r, g, b)
  if (chroma === 0) return { hue: 0, chroma }
  const sixth =
    max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4
  return { hue: sixth * 60, chroma }
}

describe('the hatch', () => {
  const classes = Object.values(risc)
  const grounds = [...classes, grafit[50], grafit[100], grafit[400], grafit[700]]

  it('is blue', () => {
    for (const ink of [HATCH.line, HATCH.casing]) {
      expect(Object.values(blau)).toContain(ink.colour)
    }
  })

  it('leaves half of the ground as it is, so the classes stay readable (FR-005)', () => {
    expect((HATCH.line.width + HATCH.casing.width) * 2).toBeLessThanOrEqual(HATCH.period)
  })

  it('never turns a class or the ground green, khaki or warm', () => {
    for (const ground of grounds) {
      for (const ink of [HATCH.line, HATCH.casing]) {
        const seen = hue(over(ink, ground))
        // Under 20 levels from grey there is no hue to speak of; above it, only blues.
        if (seen.chroma >= 20) {
          expect(seen.hue, `${ink.colour} over ${ground}`).toBeGreaterThan(180)
          expect(seen.hue, `${ink.colour} over ${ground}`).toBeLessThan(240)
        }
      }
    }
  })

  it('stands out from every class: a light stripe and a dark one', () => {
    const light = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b
    for (const ground of classes) {
      expect(light(over(HATCH.line, ground)) - light(over(HATCH.casing, ground))).toBeGreaterThan(
        120,
      )
    }
  })
})
