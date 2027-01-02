import { describe, expect, test } from 'vitest'
import { coarser } from './lidar-hd'
import {
  agreement,
  byClass,
  type ModelReport,
  markdown,
  regressions,
  type Sample,
  SLACK,
  type SlopeReport,
} from './slope-report'

const at = (painted: number, reference: number): Sample => ({ massif: 'M', painted, reference })

/** Class 1 is 30 to 35 degrees. */
const samples = [at(1, 32), at(1, 36), at(1, 41), at(1, 42), at(1, 25)]

const model = (massif: string): ModelReport => ({
  reference: { url: 'https://example.org/dtm.tif', lastModified: 'today' },
  all: agreement(samples),
  classes: byClass(samples),
  massifs: { [massif]: agreement(samples) },
})

const report = (): SlopeReport => ({
  catalonia: model('M'),
  alps: model('A'),
  archives: {
    '6-32-23': {
      tiles: 10,
      expected: 10,
      enlarged: 1,
      builtAt: '2026-12-18T10:00:00Z',
      codeHash: 'abc',
      source: '2026-09-13',
    },
  },
})

describe('agreement', () => {
  test('tells the same class, the margin and the two sides of an error apart', () => {
    expect(agreement(samples)).toEqual({
      points: 5,
      exact: 0.2,
      within: 0.4,
      gentler: 0.4,
      steeper: 0.2,
    })
  })

  test('groups by the class of the reference and keeps the empty ones', () => {
    const classes = byClass(samples)
    expect(Object.values(classes).map(({ points }) => points)).toEqual([1, 1, 1, 2, 0])
  })
})

describe('regressions', () => {
  test('the same report is not worse', () => {
    expect(regressions(report(), report())).toEqual([])
  })

  test('a change inside the slack passes and one over it does not', () => {
    const before = report()
    const now = report()
    now.alps.all.within = before.alps.all.within - SLACK / 2
    expect(regressions(before, now)).toEqual([])
    now.alps.all.within = before.alps.all.within - SLACK * 2
    expect(regressions(before, now)).toEqual([
      'alps, all: within tolerance 40.0 % before, 39.0 % now',
    ])
  })

  test('one massif painted gentler is a stop even when the total holds', () => {
    const now = report()
    now.catalonia.massifs.M = { ...agreement(samples), gentler: 0.5 }
    expect(regressions(report(), now)).toEqual(['M: painted gentler 40.0 % before, 50.0 % now'])
  })

  test('slopes a little low everywhere are a stop, inside the margin too', () => {
    const now = report()
    now.catalonia.all = { ...now.catalonia.all, exact: 0.1 }
    expect(regressions(report(), now)).toEqual([
      'catalonia, all: same class 20.0 % before, 10.0 % now',
    ])
  })

  test('more tiles from a coarser model are a stop', () => {
    const now = report()
    for (const archive of Object.values(now.archives)) archive.enlarged = 5
    expect(regressions(report(), now)).toEqual(['6-32-23: enlarged 10.0 % before, 50.0 % now'])
  })

  test('fewer points, a missing archive and missing tiles are stops', () => {
    const now = report()
    now.alps.massifs = {}
    now.archives = {}
    expect(regressions(report(), now)).toEqual([
      'A: 5 points before, 0 now',
      '6-32-23: the archive is gone',
    ])
    const holes = report()
    for (const archive of Object.values(holes.archives)) {
      archive.tiles = 9
      archive.enlarged = 0
    }
    expect(regressions(report(), holes)).toEqual(['6-32-23: 10 tiles before, 9 now'])
  })
})

test('the text says where the reference ends', () => {
  const text = markdown(report())
  expect(text).toContain("No n'hi ha cap a la resta dels Pirineus ni a Suïssa, Itàlia o Àustria.")
  expect(text).toContain('| 6-32-23 | 10 de 10 | 10.0 % | 2026-09-13 | 2026-12-18 |')
})

test('coarser cells are the mean of the fine ones, and a hole stays a hole', () => {
  const data = [1, 3, 10, 10, 5, 7, 10, -9999]
  const grid = coarser({ x0: 0, y0: 10, res: 2.5, w: 4, h: 2, data }, 2)
  expect(grid).toMatchObject({ x0: 0, y0: 10, res: 5, w: 2, h: 1 })
  expect(Array.from(grid.data)).toEqual([4, Number.NaN])
})
