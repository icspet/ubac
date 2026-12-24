import { describe, expect, it } from 'vitest'
import { NO_PROBLEM_HERE } from './point-text'
import { type PointSource, type PointStatus, type PointViewInput, pointView } from './point-view'
import type { Bulletin, DangerLevel } from './read'

const bulletin = (extra: Partial<Bulletin> = {}): Bulletin => ({
  source: { name: undefined, url: undefined },
  validFrom: new Date('2026-12-23T16:00:00Z'),
  validTo: new Date('2026-12-24T16:00:00Z'),
  danger: [
    { level: 2, lower: undefined, upper: 1800, period: 'all_day' },
    { level: 3, lower: 1800, upper: undefined, period: 'all_day' },
  ],
  problems: [
    { name: 'Wind slab', aspects: ['N'], lower: undefined, upper: undefined, period: 'all_day' },
  ],
  aspects: undefined,
  ...extra,
})

const source = (extra: Partial<PointSource> = {}): PointSource => ({
  region: 'ES-CT-RF',
  service: 'ICGC',
  status: 'ready',
  bulletin: bulletin(),
  rating: undefined,
  ...extra,
})

const rated = (level: DangerLevel) => ({ level, variants: {} })

const view = (extra: Partial<PointViewInput> = {}) =>
  pointView({
    sources: [source()],
    summary: 'ready',
    elevation: 2300,
    aspect: 0,
    now: new Date('2026-12-24T08:00:00Z'),
    ...extra,
  })

describe('what the point card shows', () => {
  it('gives the level, its band, the validity and the service', () => {
    expect(view()).toMatchObject({
      rows: [{ level: 3, label: '' }],
      detail: 'Above 1800 m',
      meta: 'Until 24 Dec, 17:00, ICGC',
      problems: 'Wind slab: N.',
      expired: false,
      canRetry: false,
    })
  })

  it('keeps the level where no problem matches the point', () => {
    expect(view({ aspect: 180 })).toMatchObject({
      rows: [{ level: 3 }],
      problems: NO_PROBLEM_HERE,
    })
  })

  it('says when the bulletin has expired, and keeps what it said', () => {
    expect(view({ now: new Date('2026-12-24T17:00:00Z') })).toMatchObject({
      rows: [{ level: 3 }],
      meta: 'Expired 24 Dec, 17:00, ICGC',
      expired: true,
    })
  })

  it('says it is not zero danger at level 1', () => {
    const low = bulletin({
      danger: [{ level: 1, lower: undefined, upper: undefined, period: 'all_day' }],
    })
    expect(view({ sources: [source({ bulletin: low })] }).detail).toBe(
      'Danger 1 is not zero danger.',
    )
  })

  it('shows morning and afternoon', () => {
    const split = bulletin({
      danger: [
        { level: 2, lower: undefined, upper: undefined, period: 'earlier' },
        { level: 4, lower: undefined, upper: undefined, period: 'later' },
      ],
    })
    expect(view({ sources: [source({ bulletin: split })] }).rows).toEqual([
      { level: 2, label: 'Earlier' },
      { level: 4, label: 'Later' },
    ])
  })

  it('shows two services, the higher first', () => {
    const second = source({
      region: 'IT-MeteoMont-06-1',
      service: 'METEOMONT',
      bulletin: bulletin({
        danger: [{ level: 4, lower: undefined, upper: undefined, period: 'all_day' }],
      }),
    })
    const shown = view({ sources: [source({ service: 'AINEVA Piemonte' }), second], aspect: 180 })
    expect(shown.rows).toEqual([
      { level: 4, label: 'METEOMONT' },
      { level: 3, label: 'AINEVA Piemonte' },
    ])
    expect(shown.problems).toBe(NO_PROBLEM_HERE)
  })

  it('shows once two regions of a service that say the same', () => {
    const shown = view({ sources: [source(), source({ region: 'ES-CT-PP' })] })
    expect(shown.groups.map((g) => g.regions)).toEqual([['ES-CT-RF', 'ES-CT-PP']])
    expect(shown.rows).toHaveLength(1)
  })

  it('gives the level of the day summary where only that is read', () => {
    const swiss = source({ service: 'SLF', status: 'level-only', rating: rated(4) })
    delete swiss.bulletin
    expect(view({ sources: [swiss] })).toMatchObject({
      rows: [{ level: 4, label: 'Highest' }],
      detail: 'Highest of the day in the region',
      meta: 'Regional level only, SLF',
    })
  })
})

describe('no state leaves the card without a level and without an explanation (SC-003)', () => {
  const cases: [PointStatus, PointViewInput['summary'], string, boolean][] = [
    ['missing', 'none', 'No bulletin for today', false],
    ['missing', 'ready', 'No bulletin for today', false],
    ['failed', 'ready', 'Bulletin did not load', true],
    ['unreadable', 'ready', 'Bulletin cannot be read', false],
    ['ready', 'ready', 'No danger rating', false],
    ['level-only', 'error', 'Bulletin did not load', true],
    ['level-only', 'ready', 'No bulletin for today', false],
  ]
  it.each(cases)('%s with a %s summary', (status, summary, words, canRetry) => {
    const unrated = [{ level: undefined, lower: undefined, upper: undefined, period: 'all_day' }]
    const bare = source({ status, bulletin: bulletin({ danger: unrated as never }) })
    if (status !== 'ready') delete bare.bulletin
    expect(view({ sources: [bare], summary })).toMatchObject({ rows: [], words, canRetry })
  })

  it('says rows it cannot read, with or without a level for the day', () => {
    const unread = source({ bulletin: bulletin({ danger: null }) })
    expect(view({ sources: [unread] })).toMatchObject({
      rows: [],
      words: 'Bulletin cannot be read',
    })
    expect(view({ sources: [{ ...unread, rating: rated(3) }] })).toMatchObject({
      rows: [{ level: 3 }],
      meta: 'Cannot be read: ICGC',
    })
  })

  it('gives the day’s highest, and why, when the file does not arrive or cannot be read', () => {
    for (const status of ['failed', 'unreadable', 'missing'] as const) {
      const bare = source({ status, rating: rated(3) })
      delete bare.bulletin
      const shown = view({ sources: [bare] })
      expect(shown.rows).toEqual([{ level: 3, label: 'Highest' }])
      expect(shown.meta).toMatch(/Did not load|Cannot be read|No bulletin/)
    }
  })
})
