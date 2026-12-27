import { describe, expect, it } from 'vitest'
import type { LineProfile } from '../track/profile'
import {
  POSTER,
  type PosterCanvas,
  photoNotice,
  pointsAlong,
  posterFigures,
  posterPanel,
} from './poster'

const profile = (slopes: (number | null)[], summary: Partial<LineProfile['summary']> = {}) =>
  ({
    summary: {
      distance: 2840,
      ascent: 0,
      descent: 1234,
      highest: 3404,
      lowest: 2170,
      ...summary,
    },
    missingElevation: summary.descent === null,
    columns: slopes.map((slope, i) => ({
      from: i * 100,
      to: i * 100 + 100,
      elevation: 3000,
      slope,
      incomplete: slope === null,
    })),
  }) as unknown as LineProfile

const text = {
  name: '',
  date: '',
  notes: ['Slope is not avalanche danger.', 'Avalanche bulletins: avalanches.org'],
  credit: 'Ubac. Map: © OpenStreetMap contributors. Photo: PNOA.',
  font: 'sans',
  mono: 'mono',
}

/** A canvas whose letters are half as wide as they are tall. */
function canvas() {
  const written: { words: string; x: number; y: number; font: string }[] = []
  const g = {
    font: '',
    measureText(words: string) {
      const size = Number(/(\d+)px/.exec(String(this.font))?.[1])
      return { width: (words.length * size) / 2 }
    },
    fillText(words: string, x: number, y: number) {
      written.push({ words, x, y, font: String(this.font) })
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
  } as Record<string, unknown>
  for (const name of [
    'arc',
    'beginPath',
    'clip',
    'drawImage',
    'fill',
    'fillRect',
    'lineTo',
    'moveTo',
    'rect',
    'restore',
    'roundRect',
    'save',
    'stroke',
  ]) {
    g[name] = () => {}
  }
  return { g: g as unknown as PosterCanvas, written }
}

const drawn = (...args: [LineProfile, typeof text, string[]?]) => {
  const { g, written } = canvas()
  const panel = posterPanel(g, ...args)
  panel.draw()
  return { panel, written, all: written.map((w) => w.words).join(' ') }
}

describe('posterPanel', () => {
  it('writes the figures in the mono face, the key, the warning and the credit', () => {
    const { written, all, panel } = drawn(profile([33, 47]), text)
    expect(all).toContain('Distance')
    expect(written.find((w) => w.words === '2.8 km')?.font).toContain('mono')
    expect(all).toContain('45° and over')
    expect(all).toContain('Slope is not avalanche danger.')
    expect(all).toContain(text.credit)
    expect(all).toContain('avalanches.org. ')
    expect(all).toContain('Terrain can hide parts of the line')
    expect(panel.words).toContain('Slope is not avalanche danger.')
    expect(all).not.toContain('No data')
  })

  it('fits inside the poster, and grows with what it says', () => {
    const short = drawn(profile([33]), text)
    const long = drawn(profile([33]), {
      ...text,
      name: 'A very long name of a line '.repeat(10),
      date: '27 December 2026',
    })
    expect(long.panel.height).toBeGreaterThan(short.panel.height)
    expect(long.panel.height).toBeLessThan(POSTER.height / 2)
    for (const { words, y } of long.written) {
      expect(y, words).toBeGreaterThan(0)
      expect(y, words).toBeLessThan(POSTER.height)
    }
    // Two lines at most, the second saying there was more.
    expect(long.written.filter((w) => w.font.includes('112px'))).toHaveLength(2)
    expect(long.written.some((w) => w.words.endsWith('…'))).toBe(true)
  })

  it('writes no name or date when none is typed', () => {
    const { written } = drawn(profile([33]), { ...text, name: '  ' })
    expect(written.some((w) => w.font.includes('112px'))).toBe(false)
  })

  it('says what is not known and what of the scene is missing', () => {
    const { all } = drawn(profile([33, null], { descent: null }), text, [
      'Part of the photo did not load.',
    ])
    expect(all).toContain('No data')
    expect(all).toContain('Part of the photo did not load.')
    expect(all).toContain('Dark parts of the line have no slope data.')
  })
})

describe('the steepest on the line', () => {
  it('is written whatever the view shows of it', () => {
    expect(drawn(profile([33, 47, 12]), text).all).toContain('Steepest on the line, estimated')
    expect(drawn(profile([33, 47, 12]), text).panel.words.join(' ')).toContain('estimated 47°')
  })

  it('never passes the next class, and says when a part with no data could be steeper', () => {
    expect(drawn(profile([39.97]), text).panel.words.join(' ')).toContain('estimated 39°')
    expect(drawn(profile([33, null]), text).panel.words.join(' ')).toContain('estimated ≥ 33°')
  })

  it('is not known when what has no data could hide a steep one', () => {
    expect(drawn(profile([12, null]), text).panel.words.join(' ')).toContain('estimated No data')
  })
})

describe('photoNotice', () => {
  const aneto: [number, number][] = [[0.65, 42.63]]
  const london: [number, number][] = [[-0.12, 51.5]]

  it('says nothing where the whole view has photo', () => {
    expect(photoNotice(13, aneto)).toBe('')
  })

  it('says it where no service has ground, or only part of the view', () => {
    expect(photoNotice(13, london)).toBe('No aerial photo here.')
    expect(photoNotice(13, [...aneto, ...london])).toBe('No aerial photo for part of this view.')
  })

  it('says it too far out for the photo, where a service still has the ground', () => {
    expect(photoNotice(8.5, aneto)).toContain('No aerial photo')
  })
})

describe('pointsAlong', () => {
  it('leaves no gap wider than asked, and keeps the ends', () => {
    const points = pointsAlong(
      [
        [
          [0, 42],
          [0, 42.01],
        ],
      ],
      100,
    )
    expect(points).toHaveLength(13)
    expect(points[0]).toEqual([0, 42])
    expect(points.at(-1)?.[1]).toBeCloseTo(42.01)
  })
})

describe('posterFigures', () => {
  it('never gives a figure that is not known', () => {
    expect(posterFigures(profile([], { descent: null, highest: null }))).toEqual([
      ['Distance', '2.8 km'],
      ['Descent', 'No data'],
      ['Highest', 'No data'],
      ['Lowest', '2\u202f170 m'],
    ])
  })
})
