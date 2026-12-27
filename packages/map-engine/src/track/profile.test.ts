import { describe, expect, it } from 'vitest'
import type { PointReading } from '../slope/point'
import {
  buildProfile,
  CHART_COLUMNS,
  type ProfileColumn,
  SAMPLE_STEP,
  sampleLines,
  terrainSegments,
} from './profile'
import type { TrackLines } from './track-layer'

const DEGREE = 111_195
/** `[lng, lat]` this many metres north of 42° on the Greenwich meridian. */
const north = (metres: number): [number, number] => [0, 42 + metres / DEGREE]
const metresNorth = (lat: number) => (lat - 42) * DEGREE

/**
 * Invented relief: 20° everywhere, but 47° in a face 20 m wide around 700 m, no data between
 * 1200 and 1500 m, and ground that falls 1 m each metre going north.
 */
const read = async (
  _lng: number,
  lat: number,
): Promise<Pick<PointReading, 'elevation' | 'slope'> | undefined> => {
  const d = metresNorth(lat)
  if (d >= 1200 && d < 1500) return undefined
  return { elevation: 3000 - d, slope: d >= 690 && d < 710 ? 47 : 20 }
}
const signal = new AbortController().signal
const build = (lines: TrackLines, trim = { start: 0, end: 0 }) =>
  buildProfile(lines, trim, read, signal)

describe('sampleLines', () => {
  it('spreads points every step along each segment, both ends included', () => {
    const { samples, length, step } = sampleLines([[north(0), north(1000)]])
    expect(step).toBe(SAMPLE_STEP)
    expect(length).toBeCloseTo(1000, 0)
    expect(samples[0]?.distance).toBe(0)
    expect(samples.at(-1)?.distance).toBeCloseTo(length, 6)
    for (let i = 1; i < samples.length; i++) {
      expect((samples[i]?.distance ?? 0) - (samples[i - 1]?.distance ?? 0)).toBeLessThanOrEqual(
        SAMPLE_STEP + 1e-6,
      )
    }
  })

  it('takes longer steps rather than more than the most it reads', () => {
    const { samples, step } = sampleLines([[north(0), north(100_000)]], 5, 1000)
    expect(step).toBeGreaterThan(99)
    expect(samples.length).toBeLessThanOrEqual(1002)
  })

  it('has nothing to sample in one point or in no line', () => {
    expect(sampleLines([]).samples).toEqual([])
    expect(sampleLines([[north(0)]]).samples).toEqual([])
  })
})

describe('buildProfile', () => {
  it('reads distance, ascent and descent from the terrain when the line has no elevations', async () => {
    const profile = await build([[north(0), north(1000)]])
    expect(profile.elevationSource).toBe('terrain')
    expect(profile.summary.distance).toBeCloseTo(1000, 0)
    expect(profile.summary.descent).toBeGreaterThanOrEqual(995)
    expect(profile.summary.ascent).toBe(0)
    expect(profile.missingTerrain).toBe(false)
  })

  it('says where the start, the end, the highest and the lowest point are', async () => {
    const up: TrackLines = [
      [
        [...north(0), 2000],
        [...north(500), 2400],
        [...north(1000), 1800],
      ],
    ]
    const { points, summary } = await build(up)
    expect(points.start).toMatchObject({ lat: north(0)[1], elevation: 2000, distance: 0 })
    expect(points.end).toMatchObject({ lat: north(1000)[1], elevation: 1800 })
    expect(points.highest).toMatchObject({ lat: north(500)[1], elevation: summary.highest })
    expect(points.highest?.distance).toBeCloseTo(500, 0)
    expect(points.lowest).toMatchObject({ lat: north(1000)[1], elevation: summary.lowest })
  })

  it('gives no highest or lowest point where no elevation is known', async () => {
    const { points } = await buildProfile(
      [[north(0), north(100)]],
      { start: 0, end: 0 },
      async () => 'failed',
      signal,
    )
    expect(points.start).toMatchObject({ lat: north(0)[1], elevation: null })
    expect([points.highest, points.lowest]).toEqual([null, null])
  })

  it('keeps the steepest sample of each column, however long the line', async () => {
    // 20 km: each column covers many samples, and the 20 m face is one of them.
    const profile = await build([[north(0), north(20_000)]])
    expect(profile.columns.length).toBeLessThanOrEqual(CHART_COLUMNS)
    const steepest = profile.columns.filter((c) => c.slope !== null && c.slope >= 45)
    expect(steepest.length).toBe(1)
    const face = steepest[0]
    // The column says where that sample is, so the point card there reads the same.
    expect(face && metresNorth(face.lat)).toBeGreaterThanOrEqual(690)
    expect(face && metresNorth(face.lat)).toBeLessThan(710)
    expect(face?.elevation).toBeCloseTo(3000 - metresNorth(face?.lat ?? 0), 6)
  })

  it('leaves a gap where the terrain has no data, never a flat value', async () => {
    const profile = await build([[north(0), north(2000)]])
    expect(profile.missingTerrain).toBe(true)
    const inGap = profile.columns.filter((c) => c.from >= 1200 && c.to <= 1500)
    expect(inGap.length).toBeGreaterThan(10)
    for (const c of inGap) expect([c.slope, c.elevation]).toEqual([null, null])
    // The climb across the gap is not made up.
    expect(profile.summary.descent).toBeLessThan(1750)
  })

  it('keeps the elevation where only the slope did not load, and never a flat slope', async () => {
    const partly = async (_lng: number, lat: number) => {
      const d = metresNorth(lat)
      return { elevation: 3000 - d, slope: d >= 400 && d < 600 ? null : 20 }
    }
    const profile = await buildProfile(
      [[north(0), north(1000)]],
      { start: 0, end: 0 },
      partly,
      signal,
    )
    expect(profile).toMatchObject({ missingTerrain: true, missingElevation: false })
    const inGap = profile.columns.filter((c) => c.from >= 400 && c.to <= 600)
    expect(inGap.length).toBeGreaterThan(10)
    for (const c of inGap) {
      expect(c).toMatchObject({ slope: null, incomplete: true })
      expect(c.elevation).toBeCloseTo(3000 - metresNorth(c.lat), 6)
    }
  })

  it('counts terrain that did not load as missing', async () => {
    const line: TrackLines = [[north(0), north(100)]]
    const none = await buildProfile(line, { start: 0, end: 0 }, async () => 'failed', signal)
    expect(none).toMatchObject({ missingTerrain: true, missingElevation: true })
    expect(none.columns.every((c) => c.slope === null && c.incomplete)).toBe(true)
  })

  it('says when a column drawn steep has a part without data', async () => {
    // A 100 km line: each column stands for about 417 m, and one holds both the hole and the face.
    const mixed = (slope: number) => async (_lng: number, lat: number) => {
      const d = metresNorth(lat)
      if (d >= 1000 && d < 1100) return undefined
      return { elevation: 2000, slope: d >= 1100 && d < 1200 ? slope : 10 }
    }
    const line: TrackLines = [[north(0), north(100_000)]]
    const at = (columns: ProfileColumn[]) => columns.find((c) => c.from <= 1050 && c.to > 1050)
    const steep = await buildProfile(line, { start: 0, end: 0 }, mixed(31), signal)
    expect(at(steep.columns)).toMatchObject({ slope: 31, incomplete: true })
    expect(steep.columns.filter((c) => c.incomplete)).toHaveLength(1)
    const gentle = await buildProfile(line, { start: 0, end: 0 }, mixed(29), signal)
    expect(at(gentle.columns)).toMatchObject({ slope: null, incomplete: true })
  })

  it('gives the elevation of the file when it has one, and the slope of the terrain', async () => {
    const profile = await build([
      [
        [...north(0), 100],
        [...north(1000), 600],
      ],
    ])
    expect(profile.elevationSource).toBe('file')
    expect(profile.summary).toMatchObject({ ascent: 500, descent: 0, highest: 600, lowest: 100 })
    expect(profile.columns[0]?.elevation).toBeCloseTo(100, 0)
    expect(profile.columns[0]?.slope).toBe(20)
  })

  it('uses only the trimmed line, and says how long the whole one is', async () => {
    const profile = await build([[north(0), north(2000)]], { start: 800, end: 900 })
    expect(profile.fullLength).toBeCloseTo(2000, 0)
    expect(profile.summary.distance).toBeCloseTo(300, 0)
    // The 47° face at 700 m is trimmed away.
    expect(profile.columns.every((c) => (c.slope ?? 0) < 30)).toBe(true)
  })

  it('marks where a new segment starts', async () => {
    const profile = await build([
      [north(0), north(100)],
      [north(5000), north(5100)],
    ])
    expect(profile.summary.distance).toBeCloseTo(200, 0)
    expect(new Set(profile.columns.map((c) => c.segment))).toEqual(new Set([0, 1]))
  })

  it('stops reading when it is aborted', async () => {
    const abort = new AbortController()
    let reads = 0
    const pending = buildProfile(
      [[north(0), north(5000)]],
      { start: 0, end: 0 },
      async (lng, lat) => {
        if (++reads === 5) abort.abort()
        return read(lng, lat)
      },
      abort.signal,
    )
    await expect(pending).rejects.toThrow()
    expect(reads).toBeLessThan(10)
  })
})

describe('the gradient of the line', () => {
  it('is read along the line, signed, apart from the terrain slope', async () => {
    // The invented ground falls 1 m each metre going north (45°), and reads 20° of terrain slope.
    const down = await build([[north(0), north(1000)]])
    expect(down.columns[10]?.gradient).toBeCloseTo(-45, 1)
    expect(down.columns[10]?.slope).toBe(20)
    const up = await build([[north(1000), north(0)]])
    expect(up.columns[10]?.gradient).toBeCloseTo(45, 1)
  })

  it('does not jump with the steps of the DEM pixels', async () => {
    // A 30° slope read one 7 m pixel at a time, as the point reader does.
    const stepped = async (_lng: number, lat: number) => ({
      elevation: 3000 - Math.floor(metresNorth(lat) / 7) * 7 * Math.tan(Math.PI / 6),
      slope: 30,
    })
    const line: TrackLines = [[north(0), north(1000)]]
    const profile = await buildProfile(line, { start: 0, end: 0 }, stepped, signal)
    for (const c of profile.columns.slice(5, -5)) {
      expect(Math.abs((c.gradient ?? 0) + 30)).toBeLessThan(3)
    }
  })

  it('comes from the file when the file has elevations', async () => {
    const profile = await build([
      [
        [...north(0), 100],
        [...north(1000), 100],
      ],
    ])
    expect(profile.columns[10]?.gradient).toBeCloseTo(0, 6)
  })

  it('is unknown without data, never flat', async () => {
    const profile = await build([[north(0), north(2000)]])
    for (const c of profile.columns.filter((c) => c.from >= 1200 && c.to <= 1500)) {
      expect(c.gradient).toBeNull()
    }
    // Nor read across the hole from its edges.
    expect(profile.columns.every((c) => c.gradient === null || c.gradient < -40)).toBe(true)
  })

  it('is unknown on a line too short for the terrain elevations to tell', async () => {
    // Inside one DEM pixel both ends read the same elevation, however steep the ground is.
    const pixel = async () => ({ elevation: 3000, slope: 47 })
    const line: TrackLines = [[north(0), north(6)]]
    const profile = await buildProfile(line, { start: 0, end: 0 }, pixel, signal)
    expect(profile.columns.length).toBeGreaterThan(0)
    for (const c of profile.columns) expect([c.slope, c.gradient]).toEqual([47, null])
  })

  it('leaves out an elevation no ground has', async () => {
    const profile = await build([
      [
        [...north(0), -9999],
        [...north(5), 100],
      ],
    ])
    expect(profile.columns.every((c) => c.gradient === null)).toBe(true)
  })
})

describe('terrainSegments', () => {
  const whole = { start: 0, end: 0 }
  const write = (lines: TrackLines, trim = whole) => terrainSegments(lines, trim, read, signal)

  it('gives a line without elevations a point every few metres, with the terrain under it', async () => {
    const [segment] = await write([[north(0), north(100), north(130)]])
    if (!segment) throw new Error('no segment')
    // The points of the line are all there, in order.
    expect(segment.find((p) => p[1] === north(100)[1])?.[2]).toBeCloseTo(2900, 3)
    expect(segment[0]).toEqual([...north(0), 3000])
    expect(segment.at(-1)?.[2]).toBeCloseTo(2870, 3)
    for (let i = 1; i < segment.length; i++) {
      const gap = metresNorth(segment[i]?.[1] ?? 0) - metresNorth(segment[i - 1]?.[1] ?? 0)
      expect(gap).toBeGreaterThan(0)
      expect(gap).toBeLessThanOrEqual(SAMPLE_STEP + 0.01)
    }
  })

  it('writes no elevation where the terrain has none, never a zero', async () => {
    const [segment] = await write([[north(1100), north(1600)]])
    const at = (metres: number) => segment?.find((p) => Math.abs(metresNorth(p[1]) - metres) < 3)
    expect(at(1100)).toHaveLength(3)
    expect(at(1350)).toHaveLength(2)
    expect(at(1600)).toHaveLength(3)
  })

  it('exports what is left of a trimmed line', async () => {
    const [segment] = await write([[north(0), north(1000)]], { start: 100, end: 300 })
    expect(metresNorth(segment?.[0]?.[1] ?? 0)).toBeCloseTo(100, 0)
    expect(metresNorth(segment?.at(-1)?.[1] ?? 0)).toBeCloseTo(700, 0)
    expect(segment?.[0]?.[2]).toBeCloseTo(2900, 0)
  })

  it('stops when the signal aborts', async () => {
    const abort = new AbortController()
    abort.abort()
    await expect(
      terrainSegments([[north(0), north(100)]], whole, read, abort.signal),
    ).rejects.toThrow()
  })
})
