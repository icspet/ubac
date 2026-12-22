import { describe, expect, it } from 'vitest'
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
