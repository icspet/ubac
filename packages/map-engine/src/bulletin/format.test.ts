import { describe, expect, it } from 'vitest'
import { inForce, shouldAskAfterEnd } from './day'
import { bandLabel, formatDay, formatValidity } from './format'

describe('bulletin wording', () => {
  it('says where a row applies, from the bounds given', () => {
    expect(bandLabel(2000, undefined)).toBe('Above 2000 m')
    expect(bandLabel(undefined, 'treeline')).toBe('Below treeline')
    expect(bandLabel(1800, 2400)).toBe('1800–2400 m')
    expect(bandLabel('treeline', 2400)).toBe('From treeline to 2400 m')
    // Never "all elevations": the bulletin did not say so.
    expect(bandLabel(undefined, undefined)).toBe('Elevation not given')
  })

  it('writes days and times of the Alps and the Pyrenees', () => {
    expect(formatDay('2026-12-22')).toBe('Tue 22 Dec')
    expect(formatValidity(new Date('2026-12-22T22:59:59.999Z'))).toBe('22 Dec, 23:59')
  })
})

it('is in force from its first moment to its last, never before', () => {
  // ICGC: tomorrow's starts at midnight.
  const bulletin = {
    validFrom: new Date('2026-12-25T00:00:00+01:00'),
    validTo: new Date('2026-12-25T23:59:00+01:00'),
  }
  const at = (time: string) => inForce(bulletin, new Date(time))
  expect(at('2026-12-24T23:59:00+01:00')).toBe(false)
  expect(at('2026-12-25T00:00:00+01:00')).toBe(true)
  expect(at('2026-12-25T23:59:00+01:00')).toBe(false)
  expect(inForce({ validFrom: undefined, validTo: bulletin.validTo }, new Date())).toBe(false)
})

it('asks again for an ended bulletin every five minutes for an hour', () => {
  const end = Date.parse('2026-12-24T17:00:00+01:00')
  const minute = 60_000
  const ask = (asked: number, now: number) =>
    shouldAskAfterEnd([new Date(end)], end + asked * minute, new Date(end + now * minute))
  // Asked before it ended: at once.
  expect(ask(-10, 0)).toBe(true)
  expect(ask(1, 5)).toBe(false)
  expect(ask(1, 6)).toBe(true)
  // After the first hour the usual half hour is left to do it.
  expect(ask(55, 61)).toBe(false)
  // Not ended yet, or no end given.
  expect(ask(-30, -1)).toBe(false)
  expect(shouldAskAfterEnd([], end, new Date(end + 10 * minute))).toBe(false)
})
