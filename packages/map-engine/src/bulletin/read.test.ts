import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseBulletin, parseSummary } from './read'

const fixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../apps/web/e2e/fixtures/bulletin/${name}.json`, import.meta.url),
      'utf8',
    ),
  )

const DAY = '2026-12-22'

const summary = () => parseSummary(fixture('2026-12-22.ratings'))
const level = (value: unknown, extra: Record<string, unknown> = {}) =>
  parseSummary({ maxDangerRatings: { 'ES-CT-RF': value, ...extra } }).get('ES-CT-RF')?.level

// The rule that matters most: what is missing or unknown never becomes a danger level.
describe('no state without data gets a level', () => {
  it.each([
    ['zero, which is no rating', 0],
    ['a level off the scale', 6],
    ['a negative one', -1],
    ['a fraction', 2.5],
    ['text', '3'],
    ['null', null],
    ['a list', [3]],
  ])('%s', (_, value) => {
    expect(level(value)).toBeUndefined()
  })

  it('a region the summary does not name', () => {
    expect(summary().get('ES-CT-XX')).toBeUndefined()
  })

  it('a region with only variants, without the day maximum', () => {
    const read = parseSummary({ maxDangerRatings: { 'ES-CT-RF:high': 3 } })
    expect(read.get('ES-CT-RF')?.level).toBeUndefined()
  })

  it('a region with one variant nobody can read', () => {
    expect(level(2, { 'ES-CT-RF:high': 'very bad' })).toBeUndefined()
  })

  it.each([
    ['null', null],
    ['a list', []],
    ['no ratings', {}],
    ['ratings that are not an object', { maxDangerRatings: 3 }],
    ['a web page', '<html>'],
  ])('fails on a file that is %s', (_, file) => {
    expect(() => parseSummary(file)).toThrow(/ratings/)
  })
})

describe('day summary, recorded 22 December 2026', () => {
  it('gives the day maximum per region', () => {
    const read = summary()
    expect(read.get('ES-CT-RF')?.level).toBe(2)
    expect(read.get('ES-CT-PP')?.level).toBe(1)
    expect(read.get('ES-CT-L-01')?.level).toBe(3)
    expect(read.get('AD-01')?.level).toBe(3)
    expect(read.get('FR-66')?.level).toBe(4)
    expect(read.get('ES-AR-01')?.level).toBeGreaterThanOrEqual(3)
  })

  it('keeps the upper, lower, morning and afternoon values it is given', () => {
    const read = parseSummary({
      maxDangerRatings: { 'AD-01': 3, 'AD-01:high': 3, 'AD-01:low:am': 1 },
    })
    expect(read.get('AD-01')?.variants).toEqual({ high: 3, 'low:am': 1 })
  })

  it('never paints lower than a value published for the region', () => {
    expect(level(2, { 'ES-CT-RF:high:pm': 4 })).toBe(4)
  })
})

describe('bulletin of one service', () => {
  const read = (service: string, region: string) =>
    parseBulletin(fixture(`2026-12-22-${service}`), region, DAY)

  it('reads danger by elevation, validity and source (Catalonia)', () => {
    const b = read('ES-CT', 'ES-CT-RF')
    expect(b?.danger).toEqual([
      { level: 2, lower: 2000, upper: undefined, period: 'all_day' },
      { level: 1, lower: undefined, upper: 2000, period: 'all_day' },
    ])
    expect(b?.source).toEqual({ name: 'ICGC', url: 'https://bpa.icgc.cat' })
    expect(b?.validTo?.toISOString()).toBe('2026-12-22T22:59:59.999Z')
  })

  it('reads problems with aspects and the treeline (Aran)', () => {
    const b = read('ES-CT-L', 'ES-CT-L-01')
    expect(b?.problems?.length).toBeGreaterThan(0)
    for (const problem of b?.problems ?? []) expect(problem.aspects?.length).toBeGreaterThan(0)
    expect(b?.problems?.some((p) => p.lower === 'treeline')).toBe(true)
    expect(b?.danger).toEqual([{ level: 3, lower: undefined, upper: undefined, period: 'all_day' }])
  })

  it('reads Aragon', () => {
    const b = read('ES-AR', 'ES-AR-01')
    expect(b?.danger?.length).toBeGreaterThan(0)
    expect(b?.problems?.length).toBeGreaterThan(0)
  })

  it('says a service gives no problems, as an empty list (Andorra)', () => {
    const b = read('AD', 'AD-01')
    expect(b?.problems).toEqual([])
    // Two rows without elevation, as published: neither is dropped.
    expect(b?.danger?.map((d) => [d.level, d.lower, d.upper])).toEqual([
      [3, undefined, undefined],
      [2, undefined, undefined],
    ])
  })

  it('keeps the prone aspects Météo-France gives', () => {
    const b = read('FR', 'FR-66')
    expect(b?.aspects).toContain('NW')
    expect(b?.danger?.map((d) => [d.level, d.lower, d.upper])).toEqual([
      [3, undefined, 2000],
      [4, 2000, undefined],
    ])
  })

  // Dropped without a word, the card would read as a region with no prone aspect.
  it('says when the prone aspects cannot be read, and tells it from none given', () => {
    const prone = (aspects: unknown) =>
      parseBulletin(
        {
          bulletins: [
            {
              regions: [{ regionID: 'AD-01' }],
              customData: { MeteoFrance: { avalancheProneLocation: { aspects } } },
            },
          ],
        },
        'AD-01',
        DAY,
      )?.aspects
    expect(prone(['N', 'UP'])).toBeNull()
    expect(prone([])).toBeUndefined()
    expect(prone(undefined)).toBeUndefined()
  })

  it.each([
    ['a bare list', ['N']],
    ['text', 'N'],
    ['null', null],
  ])('cannot read prone aspects given as %s', (_, avalancheProneLocation) => {
    const bulletin = {
      regions: [{ regionID: 'AD-01' }],
      customData: { MeteoFrance: { avalancheProneLocation } },
    }
    expect(parseBulletin({ bulletins: [bulletin] }, 'AD-01', DAY)?.aspects).toBeNull()
  })

  it('has nothing for a region the file does not name', () => {
    expect(read('AD', 'AD-99')).toBeUndefined()
  })

  const file = (bulletin: Record<string, unknown>) =>
    parseBulletin({ bulletins: [{ regions: [{ regionID: 'AD-01' }], ...bulletin }] }, 'AD-01', DAY)
  const rating = (extra: Record<string, unknown>) => file({ dangerRatings: [extra] })?.danger

  // One row that cannot be read drops them all: the rest alone could read lower than published.
  it.each([
    ['an unknown danger word', { mainValue: 'extreme' }],
    ['a number for the danger', { mainValue: 3 }],
    ['a bound that is not a height', { mainValue: 'low', elevation: { upperBound: 'ridge' } }],
    ['an empty elevation', { mainValue: 'low', elevation: {} }],
    [
      'bounds the wrong way round',
      { mainValue: 'low', elevation: { lowerBound: 2500, upperBound: 2000 } },
    ],
    ['an unknown time of day', { mainValue: 'low', validTimePeriod: 'night' }],
  ])('reads no danger rows with %s', (_, extra) => {
    expect(rating(extra)).toBeNull()
    expect(file({ dangerRatings: [{ mainValue: 'low' }, extra] })?.danger).toBeNull()
  })

  it('takes bounds as numbers too, and keeps no rating as no level', () => {
    expect(rating({ mainValue: 'high', elevation: { lowerBound: 2200 } })?.[0]?.lower).toBe(2200)
    expect(rating({ mainValue: 'no_rating' })?.[0]?.level).toBeUndefined()
  })

  it.each([
    ['an unknown problem', { problemType: 'slush' }],
    ['an unknown aspect', { problemType: 'wet_snow', aspects: ['N', 'UP'] }],
    ['a bad bound', { problemType: 'wet_snow', elevation: { lowerBound: {} } }],
  ])('reads no problems with %s', (_, problem) => {
    expect(file({ avalancheProblems: [problem] })?.problems).toBeNull()
  })

  it('has no danger rows when the bulletin gives none', () => {
    expect(file({})?.danger).toBeNull()
  })

  it('has no validity or link it cannot read', () => {
    const b = file({
      validTime: { endTime: 'soon' },
      source: { provider: { name: 'X', website: 'javascript:alert(1)' } },
    })
    expect(b?.validTo).toBeUndefined()
    expect(b?.source).toEqual({ name: 'X', url: undefined })
  })

  it('has no validity when the time has no zone', () => {
    const b = file({ validTime: { endTime: '2026-12-22T17:00:00' } })
    expect(b?.validTo).toBeUndefined()
  })

  it('takes the bulletin of the day from a file with two days (METEOMONT)', () => {
    const of = (from: string, to: string, mainValue: string) => ({
      regions: [{ regionID: 'IT-MeteoMont-09-1' }],
      dangerRatings: [{ mainValue, validTimePeriod: 'all_day' }],
      validTime: { startTime: `${from}T00:00:00+01:00`, endTime: `${to}T00:00:00+01:00` },
    })
    const first = of('2026-12-22', '2026-12-23', 'considerable')
    const next = of('2026-12-23', '2026-12-24', 'low')
    const level = (day: string, bulletins: unknown[]) =>
      parseBulletin({ bulletins }, 'IT-MeteoMont-09-1', day)?.danger?.[0]?.level
    expect(level(DAY, [first, next])).toBe(3)
    expect(level(DAY, [next, first])).toBe(3)
    expect(level('2026-12-23', [first, next])).toBe(1)
    expect(level('2026-12-25', [first, next])).toBeUndefined()
    // Two for the same day: neither is chosen.
    expect(() => level(DAY, [first, { ...first }, next])).toThrow(/more than one/i)
  })

  it.each([null, [], {}, { bulletins: 1 }])('fails on a file like %j', (bad) => {
    expect(() => parseBulletin(bad, 'AD-01', DAY)).toThrow(/bulletin/)
  })
})
