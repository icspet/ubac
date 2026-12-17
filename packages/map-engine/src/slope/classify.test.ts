import { risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { slopeClass, slopeColor } from './classify'

const hex = (c: string): [number, number, number] => [
  Number.parseInt(c.slice(1, 3), 16),
  Number.parseInt(c.slice(3, 5), 16),
  Number.parseInt(c.slice(5, 7), 16),
]

describe('slopeClass', () => {
  it.each([
    [0, null],
    [29.99, null],
    [30, 30],
    [34.99, 30],
    [35, 35],
    [39.99, 35],
    [40, 40],
    [44.99, 40],
    [45, 45],
    [90, 45],
  ])('maps %s degrees to class %s', (deg, cls) => {
    expect(slopeClass(deg)).toBe(cls)
  })

  it('treats NaN and negative values as unpainted', () => {
    expect(slopeClass(Number.NaN)).toBeNull()
    expect(slopeClass(-5)).toBeNull()
  })
})

describe('slopeColor', () => {
  it('is fully transparent below 30 degrees and for NaN', () => {
    expect(slopeColor(12)).toEqual([0, 0, 0, 0])
    expect(slopeColor(Number.NaN)).toEqual([0, 0, 0, 0])
  })

  it.each([
    [30, 30],
    [37, 35],
    [42, 40],
    [50, 45],
  ] as const)('paints %s degrees with the risc %s token', (deg, token) => {
    expect(slopeColor(deg)).toEqual([...hex(risc[token]), 255])
  })

  it('decodes the token hex into channels', () => {
    // Literal values, so a bug shared by the parser and the test helper cannot pass.
    expect(risc[30]).toBe('#F2D33B')
    expect(slopeColor(30)).toEqual([0xf2, 0xd3, 0x3b, 255])
  })
})
