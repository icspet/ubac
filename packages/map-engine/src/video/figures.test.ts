import { describe, expect, it } from 'vitest'
import type { ProfileColumn } from '../track/profile'
import { steepestColumn } from './figures'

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
    expect(steepestColumn(columns(null, 38), 0, 20)?.slope).toBe(38)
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
