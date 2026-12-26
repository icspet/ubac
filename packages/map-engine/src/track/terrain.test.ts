import { describe, expect, it } from 'vitest'
import type { Sample } from './profile'
import { type GroundReading, terrainAlong } from './terrain'

/** A sample every 10 m, each with its slope and aspect; null has no data. */
const along = (ground: ([slope: number, aspect?: number] | null)[], segment = 0) => {
  const samples: Sample[] = ground.map((_, i) => ({
    distance: i * 10,
    lng: 0,
    lat: 42,
    ele: undefined,
    segment: i < ground.length / 2 ? 0 : segment,
  }))
  const readings = ground.map((at): GroundReading | undefined =>
    at ? { slope: at[0], aspect: at[1] ?? Number.NaN } : undefined,
  )
  return terrainAlong(samples, readings)
}

describe('terrainAlong', () => {
  it('counts a stretch by the steeper of its ends, the threshold in', () => {
    expect(along([[20], [30], [20], [20]])).toMatchObject({ over30: 20, over35: 0, known: 30 })
    expect(along([[29.99], [29.99]])).toMatchObject({ over30: 0, known: 10 })
    expect(along([[36], [31], [34.99]])).toMatchObject({ over30: 20, over35: 10 })
  })

  it('never counts ground without data as gentle', () => {
    expect(along([[20], null, [20], [20]])).toMatchObject({ over30: 0, known: 10 })
    // The steep end was read: it counts, whatever the other is.
    expect(along([[41], null])).toMatchObject({ over30: 10, over35: 10, known: 10 })
    expect(along([null, null])).toEqual({ over30: 0, over35: 0, known: 0, faces: null })
  })

  it('adds nothing for the jump between two segments', () => {
    expect(along([[40], [40], [40], [40]], 1)).toMatchObject({ over30: 20, known: 20 })
  })

  it('tells where most of the ground faces, across north too, and leaves out what is nearly flat', () => {
    expect(along([[20, 350], [20, 10], [20, 90], [0]]).faces).toEqual({ aspect: 'N', metres: 15 })
    // A valley floor to the south under a face to the north.
    const valley = along([
      [38, 0],
      [38, 0],
      [1, 180],
      [1, 180],
      [1, 180],
      [1, 180],
    ])
    expect(valley.faces?.aspect).toBe('N')
    expect(along([[0], [0]]).faces).toBeNull()
  })
})
