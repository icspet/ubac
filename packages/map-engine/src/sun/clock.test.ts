import { describe, expect, it } from 'vitest'
import { clockText, momentOf, placeTime } from './clock'

describe('the time of the place', () => {
  it.each([
    ['2026-12-25', 9 * 60, '2026-12-25T08:00:00.000Z'],
    ['2026-07-01', 9 * 60, '2026-07-01T07:00:00.000Z'],
    ['2026-12-25', 0, '2026-12-24T23:00:00.000Z'],
    // The clocks change on 29 March and on 25 October 2026, at 01:00 UTC.
    ['2026-03-29', 60, '2026-03-29T00:00:00.000Z'],
    ['2026-03-29', 4 * 60, '2026-03-29T02:00:00.000Z'],
    ['2026-10-25', 60, '2026-10-24T23:00:00.000Z'],
    ['2026-10-25', 4 * 60, '2026-10-25T03:00:00.000Z'],
  ])('%s at %i minutes', (day, minutes, utc) => {
    expect(momentOf({ day, minutes })?.toISOString()).toBe(utc)
    expect(placeTime(new Date(utc))).toEqual({ day, minutes })
  })

  it('gives a moment to an hour the change of clocks skips', () => {
    const moment = momentOf({ day: '2026-03-29', minutes: 150 }) as Date
    expect([90, 150, 210]).toContain(placeTime(moment).minutes)
  })

  it.each(['0002-12-21', '0026-12-21', '0999-12-21'])('takes the year being typed: %s', (day) => {
    const moment = momentOf({ day, minutes: 720 }) as Date
    expect(placeTime(moment).day).toBe(day)
  })

  it('is undefined for what is no day', () => {
    expect(momentOf({ day: '', minutes: 0 })).toBeUndefined()
    expect(momentOf({ day: '12026-12-21', minutes: 0 })).toBeUndefined()
  })

  it('is written with two figures', () => {
    expect(clockText(485)).toBe('08:05')
  })
})
