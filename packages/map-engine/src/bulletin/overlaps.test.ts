import { describe, expect, it } from 'vitest'
import { paintedLevels, paintedRating, secondRegions } from './overlaps'
import { parseSummary } from './read'

const ratings = (maxDangerRatings: Record<string, number>) => parseSummary({ maxDangerRatings })

describe('ground with two official bulletins', () => {
  it('paints the higher one, whichever service gives it', () => {
    const second = ratings({ 'IT-34-VI-01': 2, 'IT-MeteoMont-02-3': 3 })
    expect(paintedRating(second, 'IT-34-VI-01')).toEqual({ level: 3, from: 'IT-MeteoMont-02-3' })
    expect(paintedLevels(second).get('IT-34-VI-01')).toBe(3)
    const regional = ratings({ 'IT-34-VI-01': 4, 'IT-MeteoMont-02-3': 3 })
    expect(paintedRating(regional, 'IT-34-VI-01')).toEqual({ level: 4, from: 'IT-34-VI-01' })
  })

  it('names the regional service when both say the same', () => {
    const same = ratings({ 'IT-34-VI-01': 3, 'IT-MeteoMont-02-3': 3 })
    expect(paintedRating(same, 'IT-34-VI-01')?.from).toBe('IT-34-VI-01')
  })

  it('takes the highest of several regions of the second service', () => {
    expect(secondRegions('IT-34-BL-06').length).toBeGreaterThan(1)
    const read = ratings({ 'IT-34-BL-06': 1, 'IT-MeteoMont-02-2': 2, 'IT-MeteoMont-02-3': 4 })
    expect(paintedLevels(read).get('IT-34-BL-06')).toBe(4)
  })

  it('counts a second service over a small share of a large region', () => {
    const lakes = ratings({ 'IT-25-BS-02': 2, 'IT-MeteoMont-04-2': 3, 'IT-MeteoMont-04-3': 2 })
    expect(paintedRating(lakes, 'IT-25-BS-02')).toEqual({ level: 3, from: 'IT-MeteoMont-04-2' })
    const como = ratings({ 'IT-25-CO-01': 2, 'IT-MeteoMont-04-1': 3, 'IT-MeteoMont-04-3': 2 })
    expect(paintedRating(como, 'IT-25-CO-01')).toEqual({ level: 3, from: 'IT-MeteoMont-04-1' })
  })

  it('paints a strip of Livigno by the higher of its bulletin and that of METEOMONT', () => {
    const military = ratings({ 'IT-25-SO-LI': 2, 'IT-MeteoMont-04-1': 3 })
    expect(paintedLevels(military).get('IT-25-SO-LI')).toBe(3)
    const local = ratings({ 'IT-25-SO-LI': 3, 'IT-MeteoMont-04-1': 2 })
    expect(paintedLevels(local).get('IT-25-SO-LI')).toBe(3)
  })

  it('paints the only one there is, also when the regional one is not in the summary', () => {
    expect(paintedLevels(ratings({ 'IT-MeteoMont-02-3': 2 })).get('IT-34-VI-01')).toBe(2)
    expect(paintedLevels(ratings({ 'IT-34-VI-01': 2 })).get('IT-34-VI-01')).toBe(2)
  })

  it('has no level when neither has one, and changes no other region', () => {
    const none = ratings({ 'IT-34-VI-01': 0, 'IT-MeteoMont-02-3': 0, 'AD-01': 1 })
    expect(paintedRating(none, 'IT-34-VI-01')).toBeUndefined()
    expect([...paintedLevels(none)]).toEqual([['AD-01', 1]])
  })
})
