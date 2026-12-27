import { describe, expect, it } from 'vitest'
import type { LineProfile, ProfileColumn } from '../track/profile'
import { type Canvas2D, wrap } from './canvas'
import { columnColour, slopeColour } from './line-paint'
import { frameFigures, panelPainter, TEXT_COLOURS } from './panel'
import { VIDEO } from './path'

const profile = (slopes: (number | null)[], more: Partial<ProfileColumn> = {}): LineProfile => {
  const columns = slopes.map((slope, i) => ({
    from: i * 100,
    to: i * 100 + 100,
    distance: i * 100,
    lng: 0,
    lat: 42,
    segment: 0,
    elevation: 3000 - i * 50,
    slope,
    aspect: slope === null ? null : 44,
    gradient: null,
    incomplete: slope === null,
    ...more,
  }))
  return {
    fullLength: slopes.length * 100,
    summary: {
      distance: slopes.length * 100,
      ascent: 0,
      descent: 1234,
      highest: 3000,
      lowest: 2000,
    },
    elevationSource: 'terrain',
    step: 5,
    terrain: { over30: 0, over35: 0, known: 0, faces: null },
    columns,
    points: { start: null, end: null, highest: null, lowest: null },
    missingTerrain: slopes.includes(null),
    missingElevation: false,
  }
}

/** Every text written in a frame, with its place. */
function frame(
  of: LineProfile,
  at: number,
  { missing, ...text }: Partial<Parameters<typeof panelPainter>[2]> & { missing?: string } = {},
) {
  const written: { words: string; y: number; size: number }[] = []
  const fills = new Set<unknown>()
  const stops: [number, number][] = []
  /** The bars of the chart and the boxes hatched: left and width. */
  const bars: [number, number][] = []
  const hatched: [number, number][] = []
  const g = {
    font: '',
    set fillStyle(colour: unknown) {
      fills.add(colour)
    },
    createLinearGradient: () => ({
      addColorStop: (at: number, colour: string) =>
        stops.push([at * VIDEO.height, Number(/([\d.]+)\)$/.exec(colour)?.[1])]),
    }),
    measureText: (words: string) => ({ width: words.length * size() * 0.5 }),
    fillText: (words: string, _: number, y: number) => written.push({ words, y, size: size() }),
    fillRect: (left: number, _: number, wide: number) => bars.push([left, wide]),
    rect: (left: number, _: number, wide: number) => hatched.push([left, wide]),
    ...Object.fromEntries(
      [
        ...['arc', 'beginPath', 'clip', 'fill', 'lineTo', 'moveTo'],
        ...['restore', 'roundRect', 'save', 'stroke'],
      ].map((name) => [name, () => {}]),
    ),
  }
  const size = () => Number(/(\d+)px/.exec(g.font)?.[1])
  const words = {
    font: 'sans-serif',
    name: null,
    notes: ['Slope is not avalanche danger.'],
    credit: 'Sources',
    ...text,
  }
  panelPainter(g as unknown as Canvas2D, of, words)(at, missing)
  return { written, words: written.map((w) => w.words), fills, stops, bars: bars.slice(1), hatched }
}

/** The shade drawn at a height, from the stops of the gradient. */
function shadeOf(stops: [number, number][], y: number) {
  const after = Math.max(
    1,
    stops.findIndex(([at]) => at >= y),
  )
  const [[a, from], [b, to]] = [stops[after - 1], stops[after]] as [
    [number, number],
    [number, number],
  ]
  return b > a ? from + ((to - from) * (y - a)) / (b - a) : to
}
const LAST = VIDEO.fps * VIDEO.seconds - 1

describe('what a frame says', () => {
  it('has the slope, where it faces, the drop, the legend, the note and the sources', () => {
    const { words } = frame(profile([20, 41, 33]), 0)
    expect(words).toEqual(expect.arrayContaining(['20°', 'NE', '0 m', 'at 3\u202f000 m']))
    for (const said of ['Under 30°', '45° and over', 'Slope is not avalanche danger.', 'Sources'])
      expect(words).toContain(said)
  })

  it('says no data, and never 0° nor the colour of gentle ground', () => {
    const { words, bars, hatched } = frame(profile([null, null]), 200)
    expect(words).toContain('No data')
    expect(words.filter((w) => /^(≥ )?\d+°$/.test(w))).toEqual([])
    expect(bars).toEqual([])
    // The figure, the two columns and the legend.
    expect(hatched).toHaveLength(4)
  })

  it('hatches what is not known, and draws no bar of a made up height', () => {
    const known = frame(profile([20, 41]), 0)
    expect(known.hatched).toEqual([])
    expect(known.words).not.toContain('No data')
    const flat = profile([20, 25, 41])
    const [, middle] = flat.columns
    if (middle) middle.elevation = null
    const { bars, hatched, words } = frame(flat, 0)
    expect(bars).toHaveLength(2)
    expect(hatched[0]?.[0]).toBeCloseTo(70 + 940 / 3)
    expect(words).toContain('No data')
    // Steep ground with a part not read keeps its colour, under the hatch.
    const partly = frame(profile([41], { incomplete: true }), 0)
    expect(partly.fills).toContain(slopeColour(41))
    expect(partly.hatched.length).toBeGreaterThan(0)
    // Gentle ground with a part not read is no data.
    expect(columnColour({ ...(middle as ProfileColumn), incomplete: true })).toBe(slopeColour(null))
  })

  it('says that the drop leaves out a part', () => {
    const said = 'The drop leaves out the part with no data.'
    expect(frame({ ...profile([41]), missingElevation: true }, LAST).words).toContain(said)
    expect(frame(profile([41]), LAST).words).not.toContain(said)
  })

  it('ends with the steepest, the whole drop and the length', () => {
    const { words } = frame(profile([20, 41, 33]), LAST)
    expect(words).toEqual(
      expect.arrayContaining(['Steepest on the line, estimated', '41°', '1\u202f234 m', '0.3 km']),
    )
    expect(frame(profile([20, 41, null]), LAST).words).toContain('≥ 41°')
    expect(frame(profile([20, 29, null]), LAST).words).toContain('No data')
  })

  it('never rounds into another class', () => {
    expect(frame(profile([29.96]), LAST).words).toContain('29°')
    expect(frame(profile([44.8]), LAST).words).toContain('44°')
    expect(frame(profile([45]), LAST).words).toContain('45°')
  })

  it('holds a figure for some frames, and it is the steepest they pass', () => {
    const of = profile(Array.from({ length: 200 }, (_, i) => (i * 7) % 50))
    const figures = frameFigures(of, VIDEO)
    const all = Array.from({ length: LAST }, (_, i) => figures(i).slope)
    const changes = all.filter((slope, i) => i > 0 && slope !== all[i - 1]).length
    expect(changes).toBeLessThanOrEqual(LAST / 7)
    // Every class the line has is said at some frame.
    expect(Math.max(...all.map(Number))).toBe(49)
  })

  it('keeps every text inside, with a long name, every note and the longest sources', () => {
    const credit = 'Photo and map credit, '.repeat(30).trim()
    const { written } = frame(profile([41]), LAST, {
      name: 'A very long name of a line that does not fit '.repeat(4),
      notes: Array(7).fill('Terrain above and beside the line can avalanche too.'),
      credit,
    })
    // Every source is named to the end, however many there are.
    const small = written.filter(({ size }) => size === 22).map(({ words }) => words)
    expect(small.join(' ')).toBe(credit)
    const bottom = written.filter(({ y, size }) => y > 1300 && (size === 32 || size === 22))
    for (const { words, size } of bottom) expect(words.length * size * 0.5).toBeLessThanOrEqual(940)
    for (const { y } of written) expect(y).toBeLessThan(VIDEO.height - 20)
    const [notes, credits] = [32, 22].map((s) => bottom.filter((w) => w.size === s).map((w) => w.y))
    expect(Math.min(...(credits ?? [])) - Math.max(...(notes ?? []))).toBeGreaterThanOrEqual(26)
    expect(written.filter(({ y }) => y < 300)).toHaveLength(2)
  })

  it('reads over white snow', () => {
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) =>
        v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
      ) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const hex = (c: string) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16))
    const { written, stops } = frame(profile([41]), 0, {
      name: 'Two lines of name '.repeat(6),
      missing: 'Part of the relief did not load.',
    })
    expect(written.map(({ words }) => words)).toContain('Part of the relief did not load.')
    for (const { y, size } of written) {
      const shade = Math.min(shadeOf(stops, y), shadeOf(stops, y - size))
      const ground = lum([14, 15, 18].map((c) => 255 + (c - 255) * shade))
      const contrast = (lum(hex(TEXT_COLOURS.soft)) + 0.05) / (ground + 0.05)
      expect(contrast).toBeGreaterThan(4.5)
    }
  })
})

describe('wrap', () => {
  const measure = (text: string) => text.length
  it('breaks between words, and inside one only when it does not fit alone', () => {
    expect(wrap('one two three', 8, 3, measure)).toEqual(['one two', 'three'])
    expect(wrap('abcdefghijkl', 5, 3, measure)).toEqual(['abcde', 'fghij', 'kl'])
  })
  it('says when there was more', () => {
    expect(wrap('one two three four', 8, 2, measure)).toEqual(['one two', 'three f…'])
    expect(wrap('', 8, 2, measure)).toEqual([])
  })
})
