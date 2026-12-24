import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { atPoint, problemsAt } from './at-point'
import { ASPECTS, type Bulletin, type DangerRow, type Problem, parseBulletin } from './read'

const FIXTURES = new URL('../../../../apps/web/e2e/fixtures/bulletin/', import.meta.url)

/** Every region of every recorded bulletin. */
const recorded = readdirSync(FIXTURES)
  .filter((name) => /^\d{4}-\d\d-\d\d-.+\.json$/.test(name))
  .flatMap((name) => {
    const file = JSON.parse(readFileSync(new URL(name, FIXTURES), 'utf8')) as {
      bulletins: { regions: { regionID: string }[] }[]
    }
    const day = name.slice(0, 10)
    return file.bulletins
      .flatMap((b) => b.regions.map((r) => r.regionID))
      .map((region) => {
        const bulletin = parseBulletin(file, region, day)
        if (!bulletin) throw new Error(`no bulletin of ${region}`)
        return { region, bulletin }
      })
  })

const of = (region: string): Bulletin => {
  const found = recorded.find((r) => r.region === region)
  if (!found) throw new Error(`not recorded: ${region}`)
  return found.bulletin
}

/** The band as published, with no margin. A treeline bound has no height here. */
const within = (band: Pick<DangerRow, 'lower' | 'upper'>, elevation: number) =>
  (typeof band.lower !== 'number' || elevation >= band.lower) &&
  (typeof band.upper !== 'number' || elevation <= band.upper)

const ofPeriod = (rows: DangerRow[], period: string) =>
  rows.filter((r) => period === 'all_day' || r.period === 'all_day' || r.period === period)

const ELEVATIONS = Array.from({ length: 161 }, (_, i) => i * 25)
const BEARINGS = [Number.NaN, ...Array.from({ length: 72 }, (_, i) => i * 5)]

describe('the level of a point over every recorded bulletin (SC-002)', () => {
  it('covers Météo-France, ICGC, a treeline service and one with morning and afternoon', () => {
    const regions = recorded.map((r) => r.region)
    for (const prefix of ['FR-', 'ES-CT-', 'AT-07-']) {
      expect(regions.some((r) => r.startsWith(prefix))).toBe(true)
    }
    const rows = recorded.flatMap((r) => r.bulletin.danger ?? [])
    expect(rows.some((r) => r.lower === 'treeline')).toBe(true)
    expect(rows.some((r) => r.period === 'later')).toBe(true)
  })

  it('is one of those published, and never under the one of its band', () => {
    const wrong: string[] = []
    for (const { region, bulletin } of recorded) {
      const rows = bulletin.danger ?? []
      expect(rows.length).toBeGreaterThan(0)
      const published = rows.map((r) => r.level)
      for (const elevation of ELEVATIONS) {
        const periods = atPoint({ bulletin, rating: undefined }, elevation).periods
        const split = rows.some((r) => r.period !== 'all_day')
        expect(periods.map((p) => p.period)).toEqual(split ? ['earlier', 'later'] : ['all_day'])
        for (const { period, level } of periods) {
          const covering = ofPeriod(rows, period).filter((r) => within(r, elevation))
          const least = Math.max(0, ...covering.map((r) => r.level ?? 0))
          if ((level ?? 0) < least || !published.includes(level)) {
            wrong.push(`${region} ${elevation} ${period}: ${level} under ${least}`)
          }
        }
      }
    }
    expect(wrong).toEqual([])
  })

  it('keeps every problem whose band and aspects hold the point', () => {
    const wrong: string[] = []
    const holds = (p: Problem, elevation: number, bearing: number) =>
      within(p, elevation) &&
      (!p.aspects ||
        Number.isNaN(bearing) ||
        p.aspects.includes(ASPECTS[Math.floor((bearing + 22.5) / 45) % 8] as never))
    for (const { region, bulletin } of recorded) {
      const problems = bulletin.problems ?? []
      for (const elevation of ELEVATIONS) {
        for (const bearing of BEARINGS) {
          const listed = problemsAt(problems, elevation, bearing)
          for (const problem of problems) {
            if (holds(problem, elevation, bearing) && !listed.includes(problem)) {
              wrong.push(`${region} ${elevation} ${bearing}: ${problem.name}`)
            }
          }
        }
      }
    }
    expect(wrong).toEqual([])
  })
})

const row = (
  level: number | undefined,
  lower?: number | 'treeline',
  upper?: number | 'treeline',
  period: DangerRow['period'] = 'all_day',
) => ({ level, lower, upper, period }) as DangerRow

const bulletin = (danger: DangerRow[] | null, problems: Problem[] | null = []): Bulletin => ({
  source: { name: undefined, url: undefined },
  validFrom: undefined,
  validTo: undefined,
  danger,
  problems,
  aspects: undefined,
})

const at = (rows: DangerRow[], elevation: number, dayMax?: number) =>
  atPoint(
    {
      bulletin: bulletin(rows),
      rating: dayMax ? { level: dayMax as 1, variants: {} } : undefined,
    },
    elevation,
  ).periods

const BANDS = [row(2, undefined, 1800), row(3, 1800)]

describe('in doubt, the highest that could apply', () => {
  it.each([
    [1600, 2, []],
    [1699, 2, []],
    [1700, 3, ['near-bound']],
    [1800, 3, ['near-bound']],
    [1900, 3, ['near-bound']],
    [2300, 3, []],
  ])('%i m', (elevation, level, doubts) => {
    expect(at(BANDS, elevation)).toMatchObject([{ level, doubts }])
  })

  it('takes the higher one from 100 m over the bound, when the higher is below', () => {
    const rows = [row(4, undefined, 2000), row(2, 2000)]
    expect(at(rows, 2100)).toMatchObject([{ level: 4, doubts: ['near-bound'] }])
    expect(at(rows, 2101)).toMatchObject([{ level: 2, doubts: [] }])
  })

  it('does not place the treeline, and says so', () => {
    const rows = [row(2, undefined, 'treeline'), row(3, 'treeline')]
    for (const elevation of [300, 1900, 3800]) {
      expect(at(rows, elevation)).toMatchObject([{ level: 3, doubts: ['treeline'] }])
    }
  })

  it('takes the highest of the period where no band holds the height', () => {
    const rows = [row(2, undefined, 1500), row(4, 2500)]
    expect(at(rows, 2000)).toMatchObject([{ level: 4, doubts: ['gap'] }])
    // A period with a band above only: its level and that of the other period at this height.
    const split = [row(3, 2200, undefined, 'earlier'), row(2, undefined, 2200, 'later')]
    expect(at(split, 1500)).toMatchObject([
      { period: 'earlier', level: 3, doubts: ['gap'] },
      { period: 'later', level: 2, doubts: [] },
    ])
  })

  // Andorra and ICGC publish two levels and leave out which height each is for.
  it('takes the higher of two rows that give no elevation, and says so', () => {
    const rows = [row(3), row(2)]
    expect(at(rows, 2178)).toMatchObject([{ level: 3, doubts: ['no-bounds'] }])
    expect(at([row(3), row(3)], 2178)).toMatchObject([{ level: 3, doubts: [] }])
  })

  it('says when one of the rows at that height has no rating', () => {
    const rows = [row(undefined, undefined, 1800), row(2, 1800)]
    expect(at(rows, 1750)).toMatchObject([{ level: 2, doubts: ['near-bound', 'unrated'] }])
    expect(at(rows, 1000)).toMatchObject([{ level: undefined }])
  })

  it('takes the higher of the day summary when it and the rows differ', () => {
    expect(at(BANDS, 1000, 4)).toMatchObject([{ level: 4, doubts: ['differs'] }])
    expect(at(BANDS, 1000, 2)).toMatchObject([{ level: 2, doubts: ['differs'] }])
    expect(at(BANDS, 1000, 3)).toMatchObject([{ level: 2, doubts: [] }])
  })

  it('gives the highest of the day where the rows cannot be read', () => {
    const rating = { level: 3 as const, variants: {} }
    for (const input of [bulletin(null), undefined]) {
      expect(atPoint({ bulletin: input, rating }, 2000).periods).toMatchObject([
        { period: 'all_day', level: 3, doubts: ['day-highest'] },
      ])
      expect(atPoint({ bulletin: input, rating: undefined }, 2000).periods).toEqual([])
    }
  })

  it('names the band of the level, when one row gives it', () => {
    expect(at(BANDS, 2300)).toMatchObject([{ band: { lower: 1800, upper: undefined } }])
    expect(at([row(3, undefined, 1800), row(3, 1800)], 1800)[0]?.band).toBeUndefined()
  })
})

const problem = (extra: Partial<Problem> = {}): Problem => ({
  name: 'Wind slab',
  aspects: ['N'],
  lower: 2000,
  upper: undefined,
  period: 'all_day',
  ...extra,
})

describe('the problems of a point', () => {
  const listed = (p: Problem, elevation: number, bearing: number) =>
    problemsAt([p], elevation, bearing).length === 1

  it('counts both aspects within 10 degrees of a limit', () => {
    const north = problem()
    for (const bearing of [0, 22.5, 32.5, 327.5]) expect(listed(north, 2500, bearing)).toBe(true)
    for (const bearing of [33, 90, 180, 327]) expect(listed(north, 2500, bearing)).toBe(false)
  })

  it('counts 100 m beyond its band', () => {
    expect(listed(problem(), 1900, 0)).toBe(true)
    expect(listed(problem(), 1899, 0)).toBe(false)
    expect(listed(problem({ lower: 'treeline' }), 500, 0)).toBe(true)
  })

  it('lists all of the elevation on ground with no aspect, and aspects not given always', () => {
    expect(listed(problem(), 2500, Number.NaN)).toBe(true)
    expect(listed(problem(), 1000, Number.NaN)).toBe(false)
    expect(listed(problem({ aspects: undefined }), 2500, 180)).toBe(true)
  })

  it('is null when the service gives no readable list', () => {
    const input = { bulletin: bulletin(BANDS, null), rating: undefined }
    expect(atPoint(input, 2000, 0).problems).toBeNull()
  })

  it('takes the recorded treeline problem at any height', () => {
    const problems = of('ES-CT-L-01').problems ?? []
    expect(problemsAt(problems, 1000, 0).map((p) => p.name)).toEqual(['Wind slab'])
  })
})

describe('a point whose height is not known', () => {
  it('takes the highest of every row, says why, and keeps every problem', () => {
    const at = atPoint(
      {
        bulletin: {
          source: { name: undefined, url: undefined },
          validFrom: undefined,
          validTo: undefined,
          danger: [
            { level: 2, lower: undefined, upper: 1800, period: 'all_day' },
            { level: 3, lower: 1800, upper: undefined, period: 'all_day' },
          ],
          problems: [
            { name: 'Wind slab', aspects: ['N'], lower: 2500, upper: undefined, period: 'all_day' },
          ],
          aspects: undefined,
        },
        rating: undefined,
      },
      Number.NaN,
    )
    expect(at.periods).toEqual([
      { period: 'all_day', level: 3, band: undefined, doubts: ['no-height'] },
    ])
    expect(at.problems).toHaveLength(1)
  })
})
