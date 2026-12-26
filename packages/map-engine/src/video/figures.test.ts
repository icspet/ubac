import { describe, expect, it } from 'vitest'
import type { ProfileColumn } from '../track/profile'
import { steepestColumn } from '../track/terrain'
import { dropAlong } from './figures'

/** Columns of 10 m with these slopes. */
const columns = (...slopes: (number | null)[]): ProfileColumn[] =>
  slopes.map((slope, i) => ({
    from: i * 10,
    to: i * 10 + 10,
    distance: i * 10 + 5,
    lng: 0,
    lat: 42,
    segment: 0,
    elevation: 2000,
    slope,
    aspect: slope === null ? null : 45,
    gradient: null,
    incomplete: slope === null,
  }))

describe('steepestColumn', () => {
  it('is the steepest the stretch touches, at its ends too', () => {
    const line = columns(20, 41, 33, 46)
    expect(steepestColumn(line, 1, 9)?.slope).toBe(20)
    expect(steepestColumn(line, 1, 11)?.slope).toBe(41)
    expect(steepestColumn(line, 12, 29)?.slope).toBe(41)
    expect(steepestColumn(line, 0, 40)?.slope).toBe(46)
  })

  it('is no data when what is missing could be steeper than the map leaves unpainted', () => {
    expect(steepestColumn(columns(12, null, 29.9), 0, 30)).toBeNull()
    expect(steepestColumn(columns(null), 0, 10)).toBeNull()
  })

  it('still says a steep slope beside a part without data', () => {
    expect(steepestColumn(columns(null, 38), 0, 20)).toMatchObject({ slope: 38, incomplete: true })
    expect(steepestColumn(columns(20, 38), 0, 20)?.incomplete).toBe(false)
  })

  it('is no data for a column read in part', () => {
    const [column] = columns(25) as [ProfileColumn]
    expect(steepestColumn([{ ...column, incomplete: true }], 0, 10)).toBeNull()
  })

  it('is no data off the line', () => {
    expect(steepestColumn(columns(20), 50, 60)).toBeNull()
    expect(steepestColumn([], 0, 10)).toBeNull()
  })
})

describe('dropAlong', () => {
  const line = (...elevations: (number | null)[]) =>
    columns(...elevations.map(() => 20)).map((column, i) => ({
      ...column,
      elevation: elevations[i] ?? null,
    }))

  it('adds what goes down, not what goes up, and ends at the total of the profile', () => {
    const drop = dropAlong(line(2000, 1900, 1950, 1850), 210)
    expect(drop(0)).toBe(0)
    expect(drop(15)).toBeCloseTo(105)
    expect(drop(25)).toBeCloseTo(105)
    expect(drop(40)).toBeCloseTo(210)
  })

  it('is no data past ground with no elevation, and with no total', () => {
    const drop = dropAlong(line(2000, null, 1800), 200)
    expect(drop(5)).toBe(0)
    expect(drop(15)).toBeNull()
    expect(drop(25)).toBeNull()
    expect(dropAlong(line(2000, 1900), null)(15)).toBeNull()
  })

  it('is zero on a line that only climbs', () => {
    expect(dropAlong(line(1000, 1100), 0)(20)).toBe(0)
  })
})
