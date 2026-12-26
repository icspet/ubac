import { describe, expect, it } from 'vitest'
import { addDays, addMonths, dayText, longDayText, monthText, weekday, weeksOf } from './month'

describe('days', () => {
  it('go over the end of a month, of a year and of February', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    // The night the clocks change is a day like any other.
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
  })

  it('keep their number in another month, or take its last', () => {
    expect(addMonths('2026-12-26', 1)).toBe('2027-01-26')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2026-01-31', -2)).toBe('2025-11-30')
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28')
  })

  it('count the week from Monday', () => {
    expect(weekday('2026-12-21')).toBe(0)
    expect(weekday('2026-12-27')).toBe(6)
  })

  it('are written in full', () => {
    expect(dayText('2026-12-26')).toBe('Sat 26 Dec 2026')
    expect(longDayText('2026-12-26')).toBe('Saturday 26 December 2026')
    expect(monthText('2026-09')).toBe('September 2026')
  })
})

describe('weeksOf', () => {
  it('puts every day of the month under its weekday, in six weeks', () => {
    for (const [month, days] of [
      ['2026-12', 31],
      ['2027-02', 28],
      ['2027-08', 31],
    ] as const) {
      const weeks = weeksOf(month)
      expect(weeks).toHaveLength(6)
      const all = weeks.flat()
      expect(all).toHaveLength(42)
      expect(all.filter(Boolean)).toHaveLength(days)
      all.forEach((day, i) => {
        if (day) expect(weekday(day)).toBe(i % 7)
      })
    }
  })
})
