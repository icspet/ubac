import { expression, latest } from '@maplibre/maplibre-gl-style-spec'
import { describe, expect, it } from 'vitest'
import { ELEVATION_FONT } from './fonts'
import {
  formatElevation,
  parseElevation,
  peakSortKey,
  peakSortKeyExpression,
  peakTextField,
} from './peak-label'

describe('parseElevation', () => {
  it.each([
    ['3143', 3143],
    ['3404', 3404],
    ['3368.60', 3369],
    ['3368.4', 3368],
    [' 2500 ', 2500],
    [3143, 3143],
    [3143.4, 3143],
  ])('reads %j as %i m', (raw, metres) => {
    expect(parseElevation(raw)).toBe(metres)
  })

  it.each([
    [undefined],
    [null],
    [''],
    ['  '],
    ['3143 m'],
    ['3,143'],
    ['about 3000'],
    ['0'],
    ['-12'],
    ['NaN'],
    ['Infinity'],
    ['12000'],
    [Number.NaN],
    [{}],
  ])('drops %j', (raw) => {
    expect(parseElevation(raw)).toBeUndefined()
  })
})

describe('formatElevation', () => {
  it('writes whole metres with the unit and no thousands separator (decision 4)', () => {
    expect(formatElevation('3143')).toBe('3143 m')
    expect(formatElevation('4634')).toBe('4634 m')
    expect(formatElevation('987.6')).toBe('988 m')
  })

  it('is empty when there is no usable elevation', () => {
    expect(formatElevation(undefined)).toBe('')
    expect(formatElevation('3143 m')).toBe('')
  })
})

describe('peakSortKey', () => {
  const key = (prominence: number | undefined, ele: number | undefined) =>
    peakSortKey({ prominence, ele })

  it('puts the higher peak first, whatever the prominence (a lower key places first)', () => {
    expect(key(undefined, 3400)).toBeLessThan(key(undefined, 3100))
    expect(key(undefined, 3400)).toBeLessThan(key(800, 2000))
    expect(key(300, 3400)).toBeLessThan(key(2000, 3000))
  })

  it('uses prominence only to break a tie in elevation', () => {
    expect(key(800, 2000)).toBeLessThan(key(300, 2000))
  })

  it('puts a peak with prominence before one without it at the same elevation', () => {
    expect(key(300, 2500)).toBeLessThan(key(undefined, 2500))
  })

  it('copes with missing data and caps the ranges like the build schema', () => {
    expect(Number.isFinite(key(undefined, undefined))).toBe(true)
    expect(key(5000, 3000)).toBe(key(2000, 3000))
    expect(key(0, 20000)).toBe(key(0, 8190))
  })

  it('stays inside the 22 bits of a sort key', () => {
    expect(Math.abs(key(2000, 8190))).toBeLessThan(2 ** 21)
  })
})

/** Evaluates a style expression the way MapLibre does for one feature. */
function evaluate(property: string, spec: unknown, value: unknown, properties: object) {
  const compiled = expression.createPropertyExpression(value, property, spec as never)
  if (compiled.result === 'error') {
    throw new Error(`${property}: ${compiled.value.map((e) => e.message).join('; ')}`)
  }
  return compiled.value.evaluate({ zoom: 10 }, {
    type: 1,
    properties,
    geometry: { type: 'Point', coordinates: [0, 0] },
  } as never)
}

describe('peakTextField', () => {
  const field = (properties: object) =>
    evaluate('text-field', latest.layout_symbol['text-field'], peakTextField(), properties) as {
      sections: { text: string; scale: number | null; fontStack: string | null }[]
    }
  const text = (properties: object) =>
    field(properties)
      .sections.map((s) => s.text)
      .join('')

  it('puts the name first and the elevation on the line below, in the mono font', () => {
    const { sections } = field({ name: 'Aneto', ele: '3404' })
    expect(text({ name: 'Aneto', ele: '3404' })).toBe('Aneto\n3404 m')
    expect(sections[0]?.fontStack).toBeNull()
    expect(sections.at(-1)?.fontStack).toBe(ELEVATION_FONT)
  })

  it('scales the elevation to 13 px under a 14 px name', () => {
    const { sections } = field({ name: 'Aneto', ele: '3404' })
    expect(sections.at(-1)?.scale).toBeCloseTo(13 / 14, 5)
  })

  it('agrees with formatElevation on every shape of ele', () => {
    for (const ele of ['3143', '3368.60', ' 2500 ', '3143 m', '', '0', '-5', 'abc', '12000']) {
      const expected = formatElevation(ele)
      expect(text({ name: 'P', ele })).toBe(expected ? `P\n${expected}` : 'P')
    }
    expect(text({ name: 'P' })).toBe('P')
  })
})

describe('peakSortKeyExpression', () => {
  const sortKey = (properties: object) =>
    evaluate(
      'symbol-sort-key',
      latest.layout_symbol['symbol-sort-key'],
      peakSortKeyExpression(),
      properties,
    )

  it('gives the same key as peakSortKey', () => {
    const cases: { ele?: string; prominence?: string }[] = [
      { ele: '3404', prominence: '2812' },
      { ele: '3368.60' },
      { prominence: '300' },
      {},
      { ele: 'text', prominence: '' },
    ]
    const number = (raw: string | undefined) => {
      const n = Number(raw)
      return raw !== undefined && Number.isFinite(n) ? n : undefined
    }
    for (const properties of cases) {
      expect(sortKey(properties)).toBe(
        peakSortKey({ prominence: number(properties.prominence), ele: number(properties.ele) }),
      )
    }
  })
})
