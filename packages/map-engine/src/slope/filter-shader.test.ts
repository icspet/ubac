import { blau, grafit } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { filterUniforms, MARK } from './filter-shader'
import { ASPECT_MIN_SLOPE } from './slope'

describe('filterUniforms', () => {
  const limit = (degrees: number, cell: number) =>
    (Math.tan((degrees * Math.PI) / 180) * 8 * cell * 256) ** 2

  it('takes every threshold from the filter and the shared constants', () => {
    const u = filterUniforms(
      { sectors: ['N', 'NE'], slopeMin: 30, slopeMax: 45, elevationMin: 2200 },
      7,
    )
    expect(u.slopeMin).toBe(limit(30, 7))
    expect(u.slopeMax).toBe(limit(45, 7))
    expect(u.aspectSteep).toBe(limit(ASPECT_MIN_SLOPE, 7))
    expect(u.aspectMin2).toBe(limit(ASPECT_MIN_SLOPE, 7))
    expect(u.sectors).toBe(0b11)
    expect(u.elevationMin).toBe((2200 + 32768) * 256)
    expect(u.elevationMax).toBe(-1)
  })

  it('asks for the whole window wherever the filter has a slope maximum', () => {
    // A side not in memory repeats the edge pixel, which halves the slope along it.
    expect(filterUniforms({ sectors: [], slopeMax: 5 }, 7).wholeWindow).toBe(1)
    expect(filterUniforms({ sectors: [], slopeMax: 20 }, 7).wholeWindow).toBe(1)
    expect(filterUniforms({ sectors: [], slopeMin: 30 }, 7).wholeWindow).toBe(0)
  })

  it('compares degrees between the pixels, where there is no squared gradient to compare', () => {
    const u = filterUniforms({ sectors: [], slopeMin: 30, slopeMax: 45 }, 7, true)
    expect([u.slopeMin, u.slopeMax, u.aspectSteep]).toEqual([30, 45, ASPECT_MIN_SLOPE])
    expect(u.aspectMin2).toBe(limit(ASPECT_MIN_SLOPE, 7))
    expect(u.run).toBe(8 * 7 * 256)
  })

  it('leaves a condition that is not set out', () => {
    const u = filterUniforms({ sectors: [] }, 7)
    expect([u.slopeMin, u.slopeMax, u.sectors, u.elevationMin, u.elevationMax]).toEqual([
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

describe('the mark', () => {
  const inks = [MARK.fill, MARK.edge]
  const grounds = [grafit[50], grafit[100], grafit[400], grafit[700], grafit[900]]
  const light = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b

  it('is blue', () => {
    for (const ink of inks) expect(Object.values(blau)).toContain(ink.colour)
  })

  it('never turns the grey relief green or warm', () => {
    for (const ground of grounds) {
      for (const ink of inks) {
        const seen = hue(over(ink, ground))
        // Under 20 levels from grey there is no hue to speak of; above it, only blues.
        if (seen.chroma >= 20) {
          expect(seen.hue, `${ink.colour} over ${ground}`).toBeGreaterThan(180)
          expect(seen.hue, `${ink.colour} over ${ground}`).toBeLessThan(240)
        }
      }
    }
  })

  it('is soft, so the relief reads through it', () => {
    expect(MARK.fill.alpha).toBeLessThan(0.5)
  })

  it('has an edge darker than its fill over any ground', () => {
    for (const ground of grounds) {
      expect(light(over(MARK.edge, ground))).toBeLessThan(light(over(MARK.fill, ground)))
    }
  })
})
