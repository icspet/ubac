import { blau, grafit, risc } from '@ubac/design-tokens'
import type { LayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { NAME_FONT } from './fonts'
import { lineLayers, lineNameLayers } from './line-layers'
import { MUNTANYA_REGIONS, MUNTANYA_SOURCES, mountainLayerId } from './sources'
import { MOUNTAIN_MIN_ZOOM } from './zoom-bands'

const all = MUNTANYA_REGIONS.flatMap((region) => [...lineLayers(region), ...lineNameLayers(region)])
const find = (id: string): LayerSpecification => {
  const layer = all.find((l) => l.id === id)
  if (!layer) throw new Error(`no layer ${id}`)
  return layer
}
const prop = (layer: LayerSpecification, group: 'paint' | 'layout', key: string): unknown =>
  (layer as { paint?: Record<string, unknown>; layout?: Record<string, unknown> })[group]?.[key]
const filterOf = (layer: LayerSpecification): unknown => (layer as { filter?: unknown }).filter

const hex = (c: string) => c.toLowerCase()
const neutral = new Set(Object.values(grafit).map(hex))
const forbidden = new Set([...Object.values(risc), ...Object.values(blau)].map(hex))

/** Every `#rrggbb` string anywhere in a layer, including inside expressions. */
function colourStrings(value: unknown): string[] {
  if (typeof value === 'string') return /^#[0-9a-f]{6}$/i.test(value) ? [value] : []
  if (Array.isArray(value)) return value.flatMap(colourStrings)
  if (value && typeof value === 'object') return Object.values(value).flatMap(colourStrings)
  return []
}

describe.each(MUNTANYA_REGIONS)('line layers of %s (T011)', (region) => {
  const lift = find(mountainLayerId('lift', region))
  const piste = find(mountainLayerId('piste', region))
  const liftName = find(mountainLayerId('lift-name', region))
  const pisteName = find(mountainLayerId('piste-name', region))
  const valleyName = find(mountainLayerId('valley', region))
  const names = [valleyName, liftName, pisteName]

  it('reads its own archive, and the layer each feature lives in', () => {
    const sourceLayer = (l: LayerSpecification) => (l as { 'source-layer': string })['source-layer']
    const source = (l: LayerSpecification) => (l as { source: string }).source
    for (const layer of [lift, piste, liftName, pisteName, valleyName]) {
      expect(source(layer)).toBe(MUNTANYA_SOURCES[region])
    }
    expect(sourceLayer(lift)).toBe('lift')
    expect(sourceLayer(liftName)).toBe('lift')
    expect(sourceLayer(piste)).toBe('piste')
    expect(sourceLayer(pisteName)).toBe('piste')
    expect(sourceLayer(valleyName)).toBe('valley')
  })

  it('draws the lifts from z13 and names them from z13 (FR-007)', () => {
    expect(lift.minzoom).toBe(13)
    expect(liftName.minzoom).toBe(13)
    expect(lift.minzoom).toBe(MOUNTAIN_MIN_ZOOM.lift)
  })

  it('draws every aerialway kind: it does not filter on the kind', () => {
    expect(filterOf(lift)).toBeUndefined()
  })

  it('draws the pistes from z13 and names them from z14 (FR-022)', () => {
    expect(piste.minzoom).toBe(13)
    expect(pisteName.minzoom).toBe(14)
    expect(pisteName.minzoom).toBe(MOUNTAIN_MIN_ZOOM['piste-name'])
  })

  it('draws downhill and nordic pistes and never a ski touring route (FR-022)', () => {
    const filter = JSON.stringify(filterOf(piste))
    expect(filter).toContain('downhill')
    expect(filter).toContain('nordic')
    expect(filter).not.toContain('skitour')
    expect(JSON.stringify(filterOf(pisteName))).not.toContain('skitour')
  })

  it('draws pistes as thin dotted lines and lifts as thin solid lines (FR-007)', () => {
    expect(prop(piste, 'paint', 'line-dasharray')).toBeDefined()
    expect(prop(lift, 'paint', 'line-dasharray')).toBeUndefined()
    for (const layer of [lift, piste]) {
      const stops = (prop(layer, 'paint', 'line-width') as unknown[]).slice(3)
      const widths = stops.filter((_, i) => i % 2 === 1) as number[]
      expect(Math.max(...widths), layer.id).toBeLessThanOrEqual(2)
    }
  })

  it('names valleys along the line from z11 (FR-004)', () => {
    expect(valleyName.minzoom).toBe(11)
    for (const layer of names) {
      expect(prop(layer, 'layout', 'symbol-placement'), layer.id).toBe('line')
      expect(prop(layer, 'layout', 'text-font')).toEqual([NAME_FONT])
    }
  })

  it('writes the name and nothing else: no difficulty, no open or closed (FR-008)', () => {
    for (const layer of names) {
      expect(prop(layer, 'layout', 'text-field')).toEqual(['get', 'name'])
    }
  })

  it('never writes smaller than 13 px', () => {
    for (const layer of names) {
      const size = JSON.stringify(prop(layer, 'layout', 'text-size'))
      const sizes = (size.match(/\d+(\.\d+)?/g) ?? []).map(Number)
      expect(Math.min(...sizes), layer.id).toBeGreaterThanOrEqual(13)
    }
  })
})

describe('colours of lifts, pistes and valleys (SC-012, FR-007)', () => {
  it('uses only neutral grafit tokens, so no risc, blau or difficulty colour appears', () => {
    const found = all.flatMap((layer) => colourStrings(layer))
    expect(found.length).toBeGreaterThan(0)
    for (const colour of found) {
      expect(forbidden.has(hex(colour)), `${colour} is a risc or blau token`).toBe(false)
      expect(neutral.has(hex(colour)), `${colour} is not a grafit token`).toBe(true)
    }
  })

  it('gives every piste the same colour, whatever its difficulty', () => {
    for (const region of MUNTANYA_REGIONS) {
      const piste = find(mountainLayerId('piste', region))
      expect(typeof prop(piste, 'paint', 'line-color')).toBe('string')
      expect(JSON.stringify(piste).toLowerCase()).not.toContain('difficulty')
    }
  })
})
