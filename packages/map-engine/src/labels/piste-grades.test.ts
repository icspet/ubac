import { createExpression } from '@maplibre/maplibre-gl-style-spec'
import { grafit, pista, risc } from '@ubac/design-tokens'
import type { LayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { mapViews } from '../views'
import { labelLayers } from './label-layers'
import { pisteGradeLayerIds, pisteGradesShown, setPisteGrades } from './piste-grades'
import { MUNTANYA_REGIONS, mountainLayerId } from './sources'

const layers = labelLayers()
const find = (id: string) => {
  const layer = layers.find((l) => l.id === id)
  if (layer?.type !== 'line') throw new Error(`no line layer ${id}`)
  return layer
}

/** An expression of the style, evaluated as MapLibre would for a line with these properties. */
function evaluate(expression: unknown, type: 'boolean' | 'string', properties: object): unknown {
  const parsed = createExpression(expression, {
    type,
    'property-type': 'data-driven',
    expression: { parameters: ['zoom', 'feature'] },
  } as never)
  if (parsed.result === 'error') throw new Error(parsed.value[0]?.message)
  return parsed.value.evaluate({ zoom: 14 }, { properties, type: 2 } as never)
}

/** The colour a piste with these tags gets on the layer: null when it is not drawn. */
function colourOf(layer: LayerSpecification, tags: Record<string, string>): unknown {
  if (layer.type !== 'line') throw new Error(`${layer.id} is not a line layer`)
  const properties = { 'piste:type': 'downhill', ...tags }
  if (!evaluate(layer.filter, 'boolean', properties)) return null
  return evaluate(layer.paint?.['line-color'], 'string', properties)
}

describe.each(MUNTANYA_REGIONS)('piste grade colours of %s (#144)', (region) => {
  const colour = find(mountainLayerId('grade', region))
  const casing = find(mountainLayerId('grade-casing', region))

  it('paints each European grade in its own colour', () => {
    for (const [difficulty, expected] of [
      ['novice', pista.verd],
      ['easy', pista.blau],
      ['intermediate', pista.vermell],
      ['advanced', pista.negre],
    ] as const) {
      expect(colourOf(colour, { 'piste:difficulty': difficulty }), difficulty).toBe(expected)
    }
  })

  it('outlines the black piste with a light line and the others with a dark one', () => {
    expect(colourOf(casing, { 'piste:difficulty': 'advanced' })).toBe(pista.vora)
    expect(colourOf(casing, { 'piste:difficulty': 'easy' })).toBe(grafit[950])
  })

  it('leaves grey what has no grade of the four, or is not a resort piste', () => {
    const none: Record<string, string>[] = [
      {},
      { 'piste:difficulty': 'expert' },
      { 'piste:difficulty': 'freeride' },
      { 'piste:difficulty': 'extreme' },
      { 'piste:difficulty': 'blue' },
      { 'piste:difficulty': 'easy', 'piste:grooming': 'backcountry' },
      { 'piste:difficulty': 'easy', 'piste:type': 'nordic' },
      { 'piste:difficulty': 'easy', 'piste:type': 'skitour' },
    ]
    for (const tags of none) {
      expect(colourOf(colour, tags), JSON.stringify(tags)).toBeNull()
      expect(colourOf(casing, tags), JSON.stringify(tags)).toBeNull()
    }
  })

  it('starts hidden, so that grey is what a map shows until it is told otherwise', () => {
    for (const layer of [colour, casing]) expect(layer.layout?.visibility).toBe('none')
  })

  it('goes over the grey piste, the casing first', () => {
    const at = (id: string) => layers.findIndex((l) => l.id === id)
    expect(at(mountainLayerId('piste', region))).toBeLessThan(at(casing.id))
    expect(at(casing.id)).toBeLessThan(at(colour.id))
  })
})

describe('when the grade colours are on the map (#144)', () => {
  it('shows them in Relief with no line open, and in no other case', () => {
    for (const { id } of mapViews) {
      expect(pisteGradesShown(id, false), id).toBe(id === 'relief')
      expect(pisteGradesShown(id, true), `${id} with a line`).toBe(false)
    }
  })

  it('has no slope colour in the grade tokens', () => {
    const warm = new Set<string>(Object.values(risc))
    for (const value of Object.values(pista)) expect(warm.has(value), value).toBe(false)
  })

  it('turns every grade layer on and off', () => {
    const set = new Map<string, string>()
    const map = {
      setLayoutProperty: (id: string, _: 'visibility', value: string) => set.set(id, value),
    }
    setPisteGrades(map, true)
    expect([...set.keys()].sort()).toEqual(pisteGradeLayerIds().sort())
    expect(new Set(set.values())).toEqual(new Set(['visible']))
    setPisteGrades(map, false)
    expect(new Set(set.values())).toEqual(new Set(['none']))
  })
})
