import { blau, grafit, risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { PEAK_ICON, PEAK_ICON_PIXEL_RATIO, peakIconSvg } from './peak-icon'

describe('peakIconSvg', () => {
  const svg = peakIconSvg()

  it('is a small SVG of a triangle', () => {
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('<path')
    expect(svg.length).toBeLessThan(600)
  })

  it('is about 12 px wide on screen', () => {
    const width = Number(/width="(\d+)"/.exec(svg)?.[1])
    expect(width / PEAK_ICON_PIXEL_RATIO).toBeGreaterThanOrEqual(10)
    expect(width / PEAK_ICON_PIXEL_RATIO).toBeLessThanOrEqual(16)
  })

  it('uses the light text tone with the halo colour, and no warm colour (SC-012)', () => {
    const colours = (svg.match(/#[0-9a-f]{6}/gi) ?? []).map((c) => c.toLowerCase())
    expect(colours.length).toBeGreaterThan(0)
    const tokens = [...Object.values(grafit), ...Object.values(blau)].map((c) => c.toLowerCase())
    const warm = Object.values(risc).map((c) => c.toLowerCase())
    for (const colour of colours) {
      expect(tokens).toContain(colour)
      expect(warm).not.toContain(colour)
    }
    expect(colours).toContain(grafit[50].toLowerCase())
    expect(colours).toContain(grafit[950].toLowerCase())
  })

  it('has the id the peak layer asks for', () => {
    expect(PEAK_ICON).toBe('ubac-peak')
  })
})
