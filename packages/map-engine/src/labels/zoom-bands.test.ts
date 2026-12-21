import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MUNTANYA_MIN_ZOOMS, maxLabels, PEAK_MIN_ZOOM, PLACE_MIN_ZOOM } from './zoom-bands'

const SCHEMA = new URL('../../../basemap-build/ubac-muntanya.yml', import.meta.url)

/**
 * The `min_zoom` values of each layer of the Planetiler schema, by a plain line parse (no YAML
 * dependency): a scalar `min_zoom: 13`, or a block with a `default_value` and `overrides` keyed
 * by zoom. A `min_zoom` under an attribute (the piste name) counts as the layer's.
 */
function minZoomsInSchema(text: string): Record<string, number[]> {
  const zooms: Record<string, Set<number>> = {}
  let layer = ''
  let blockIndent = -1
  for (const line of text.split('\n')) {
    const id = /^ {2}- id: (\w+)/.exec(line)
    if (id?.[1]) {
      layer = id[1]
      zooms[layer] = new Set()
      blockIndent = -1
      continue
    }
    if (!layer) continue
    const indent = line.length - line.trimStart().length
    if (blockIndent >= 0 && line.trim() !== '' && indent <= blockIndent) blockIndent = -1
    const scalar = /^\s*min_zoom: (\d+)\s*$/.exec(line)
    if (scalar?.[1]) zooms[layer]?.add(Number(scalar[1]))
    else if (/^\s*min_zoom:\s*$/.test(line)) blockIndent = indent
    else if (blockIndent >= 0) {
      const value = /^\s*(?:default_value: (\d+)|(\d+):)/.exec(line)
      const zoom = value?.[1] ?? value?.[2]
      if (zoom) zooms[layer]?.add(Number(zoom))
    }
  }
  return Object.fromEntries(
    Object.entries(zooms).map(([name, set]) => [name, [...set].sort((a, b) => a - b)]),
  )
}

describe('zoom bands', () => {
  it('match the min_zoom values of ubac-muntanya.yml, layer by layer', () => {
    const schema = minZoomsInSchema(readFileSync(SCHEMA, 'utf8'))
    expect(Object.keys(schema).sort()).toEqual(Object.keys(MUNTANYA_MIN_ZOOMS).sort())
    expect(schema).toEqual(MUNTANYA_MIN_ZOOMS)
  })

  it('keeps peaks out of z9 and below (FR-004, SC-004)', () => {
    expect(Math.min(...Object.values(PEAK_MIN_ZOOM))).toBe(10)
  })

  it('orders places from the biggest to the smallest', () => {
    const { city, town, village, hamlet } = PLACE_MIN_ZOOM
    expect(city).toBeLessThan(town)
    expect(town).toBeLessThan(village)
    expect(village).toBeLessThan(hamlet)
  })
})

describe('maxLabels (SC-003)', () => {
  it.each([
    [5, 20],
    [8, 20],
    [9, 35],
    [10, 35],
    [11, 75],
    [12, 75],
    [13, 80],
    [16, 80],
  ])('allows at most what the band says at z%i on a desktop screen', (zoom, limit) => {
    expect(maxLabels(zoom, 'desktop')).toBe(limit)
  })

  it('halves the limit on a phone', () => {
    expect(maxLabels(10, 'mobile')).toBe(17)
    expect(maxLabels(12, 'mobile')).toBe(37)
  })

  it('allows more in a pitched view, from 45 degrees (Alex, T013)', () => {
    expect(maxLabels(11.6, 'desktop', 62)).toBe(140)
    expect(maxLabels(11.6, 'mobile', 62)).toBe(70)
    expect(maxLabels(10.9, 'desktop', 70)).toBe(70)
    expect(maxLabels(11.6, 'desktop', 44)).toBe(75)
  })

  it('reads a fractional zoom as its band', () => {
    expect(maxLabels(4.9, 'desktop')).toBe(20)
    expect(maxLabels(10.9, 'desktop')).toBe(35)
    expect(maxLabels(12.99, 'desktop')).toBe(75)
  })
})
