import { describe, expect, it } from 'vitest'
import type { LineProfile } from '../track/profile'
import {
  besideLine,
  bulletinLines,
  CARD,
  type CardCanvas,
  type CardText,
  cardFigures,
  cardPanel,
  groupMarks,
  keyRows,
  MIN_MAP_HEIGHT,
  servicesAlong,
} from './card'

const point = (lat: number, elevation: number | null, distance = 0) => ({
  lng: 0.6563,
  lat,
  elevation,
  distance,
})

const profile = (
  slopes: (number | null)[] = [20, 33, 48],
  more: Partial<LineProfile> = {},
): LineProfile => ({
  fullLength: slopes.length * 100,
  summary: {
    distance: slopes.length * 100,
    ascent: 12,
    descent: 1234,
    highest: 3404,
    lowest: 2170,
  },
  elevationSource: 'file',
  step: 5,
  terrain: { over30: 0, over35: 0, known: 0, faces: null },
  columns: slopes.map((slope, i) => ({
    from: i * 100,
    to: i * 100 + 100,
    distance: i * 100 + 50,
    lng: 0.6563,
    lat: 42.6,
    segment: 0,
    elevation: 3000 - i * 50,
    slope,
    aspect: null,
    gradient: null,
    incomplete: slope === null,
  })),
  points: {
    start: point(42.6314, 3404),
    end: point(42.62, 2170, 300),
    highest: point(42.6314, 3404),
    lowest: point(42.62, 2170, 300),
  },
  missingTerrain: slopes.includes(null),
  missingElevation: false,
  ...more,
})

const text = (more: Partial<CardText> = {}): CardText => ({
  name: '',
  date: 'Made on 27 December 2026',
  origin: 'From a GPX file.',
  notes: ['Slope is not avalanche danger.', 'Terrain above and beside the line can avalanche too.'],
  bulletin: {
    services: [{ name: 'ICGC', url: 'https://bpa.icgc.cat' }],
    uncovered: false,
    failed: false,
  },
  credit: 'Ubac. Map: © OpenStreetMap contributors. Relief: © Mapterhorn.',
  font: 'sans',
  mono: 'mono',
  ...more,
})

/** A canvas whose letters are half as wide as they are tall. */
function canvas() {
  const written: { words: string; x: number; y: number; size: number; right: boolean }[] = []
  const g = {
    font: '',
    measureText(words: string) {
      return { width: (words.length * Number(/(\d+)px/.exec(String(this.font))?.[1])) / 2 }
    },
    fillText(words: string, x: number, y: number) {
      const size = Number(/(\d+)px/.exec(String(this.font))?.[1])
      written.push({ words, x, y, size, right: this.textAlign === 'right' })
    },
  } as Record<string, unknown>
  for (const name of [
    ...['arc', 'beginPath', 'clip', 'fill', 'fillRect', 'lineTo', 'moveTo', 'rect'],
    ...['restore', 'roundRect', 'save', 'stroke'],
  ]) {
    g[name] = () => {}
  }
  return { g: g as unknown as CardCanvas, written }
}

function drawn(of = profile(), words = text()) {
  const { g, written } = canvas()
  const panel = cardPanel(g, of, words)
  panel.draw()
  return { panel, written, all: written.map((w) => w.words).join(' ') }
}

describe('the figures', () => {
  it('are those of the line panel, written as it writes them', () => {
    expect(cardFigures(profile())).toEqual([
      ['Distance', '300 m'],
      ['Ascent', '12 m'],
      ['Descent', '1234 m'],
      ['Highest', '3404 m'],
      ['Lowest', '2170 m'],
    ])
    expect(drawn().all).toContain('48.0° at 0.25 km')
  })

  it('say when they are missing or partial', () => {
    const summary = { distance: 300, ascent: null, descent: null, highest: null, lowest: null }
    const { all } = drawn(
      profile([null, null, null], {
        summary,
        missingElevation: true,
        points: {
          start: point(42.6314, null),
          end: point(42.62, null),
          highest: null,
          lowest: null,
        },
      }),
    )
    expect(all).toContain('No data')
    expect(all).not.toContain('0.0°')
    expect(all).toContain('No elevation for part of the line: ascent and descent leave it out.')
    expect(all).toContain('No terrain data for part of the line')
  })

  it('mark a steepest slope that could be steeper with "≥"', () => {
    const of = profile([33, 20])
    const [first] = of.columns
    if (first) first.incomplete = true
    expect(drawn(of).all).toContain('≥ 33.0°')
  })
})

describe('the key points', () => {
  it('give the elevation and coordinates to 5 decimals', () => {
    expect(keyRows(profile())).toEqual([
      { letter: 'S', label: 'Start', elevation: '3404 m', coords: '42.63140, 0.65630' },
      { letter: 'E', label: 'End', elevation: '2170 m', coords: '42.62000, 0.65630' },
      { letter: 'H', label: 'Highest', elevation: '3404 m', coords: '42.63140, 0.65630' },
      { letter: 'L', label: 'Lowest', elevation: '2170 m', coords: '42.62000, 0.65630' },
    ])
  })

  it('never invent a point or an elevation that is not known', () => {
    const rows = keyRows(
      profile([20], {
        points: { start: point(42.6, null), end: point(42.6, null), highest: null, lowest: null },
      }),
    )
    expect(rows.map((r) => r.letter)).toEqual(['S', 'E'])
    expect(rows[0]?.elevation).toBe('No data')
  })

  it('stand beside the line, never over it', () => {
    const line = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 100 + i * 20, y: 100 }))
    // At the start: further back than the line.
    const start = besideLine({ letters: 'S', x: 100, y: 100 }, line)
    expect(start.x).toBeLessThan(70)
    expect(start.y).toBeCloseTo(100)
    expect(start.at).toEqual({ x: 100, y: 100 })
    // In the middle of a straight stretch: across it.
    const middle = besideLine({ letters: 'H', x: 150, y: 100 }, line)
    expect(Math.abs(middle.y - 100)).toBeGreaterThan(40)
  })

  it('share one badge where they fall on each other', () => {
    expect(
      groupMarks(
        [
          { letter: 'S', x: 10, y: 10 },
          { letter: 'E', x: 500, y: 10 },
          { letter: 'H', x: 14, y: 12 },
        ],
        50,
      ),
    ).toEqual([
      { letters: 'S H', x: 10, y: 10 },
      { letters: 'E', x: 500, y: 10 },
    ])
  })
})

describe('the bulletin', () => {
  it('names each service of the regions of the line, once, with its address', () => {
    expect(servicesAlong([['AD-01'], ['AD-01', 'ES-CT-PP'], ['ES-CT-PP']])).toEqual({
      services: [
        { name: 'SMA', url: 'https://www.meteo.ad/en/snowstate' },
        { name: 'ICGC', url: 'https://bpa.icgc.cat' },
      ],
      uncovered: false,
    })
    // One address for two services of a family: one line for it.
    expect(servicesAlong([['IT-21-TO-01'], ['IT-25-SO-01']]).services).toEqual([
      { name: 'AINEVA Piemonte, AINEVA Lombardia', url: 'https://bollettini-en.aineva.it' },
    ])
  })

  it('says which part has none, and is never empty', () => {
    expect(servicesAlong([['AD-01'], []]).uncovered).toBe(true)
    const none = bulletinLines({ services: [], uncovered: true, failed: false })
    expect(none.join(' ')).toContain('No avalanche bulletin known to Ubac for this place.')
    const part = bulletinLines({
      services: [{ name: 'SMA', url: 'u' }],
      uncovered: true,
      failed: false,
    })
    expect(part).toContain('No avalanche bulletin known to Ubac for part of the line.')
    const failed = bulletinLines({ services: [], uncovered: false, failed: true })
    expect(failed.join(' ')).toContain('Ubac could not check')
    expect(failed).toContain('https://www.avalanches.org/')
  })

  it('never cuts an address short', () => {
    const url = 'https://warnung.vorarlberg.at/vtgdb/dist/index.html#//lwd_lagebericht_en.html'
    const bulletin = { services: [{ name: 'LWD', url }], uncovered: false, failed: false }
    const { written } = drawn(profile(), text({ bulletin }))
    expect(written.map((w) => w.words).join('')).toContain(url)
  })
})

describe('the layout', () => {
  it('writes the warning, the date, the origin and the sources', () => {
    const { all, panel } = drawn()
    for (const words of [
      'Slope is not avalanche danger.',
      'Made on 27 December 2026',
      'From a GPX file.',
      '© OpenStreetMap',
      'https://bpa.icgc.cat',
    ]) {
      expect(all).toContain(words)
      expect(panel.words.join(' ')).toContain(words)
    }
    expect(all).not.toMatch(/\b(safe|safely|easy|recommended)\b/i)
  })

  it('writes no name when there is none', () => {
    expect(drawn().all).not.toContain('Unnamed')
  })

  it('keeps a map and every line inside the picture, at its worst', () => {
    const long = 'A very long name of a line '.repeat(6)
    const notes = Array.from(
      { length: 10 },
      (_, i) =>
        `Note number ${i} about the line, as long as the longest one the panel writes on a line.`,
    )
    const bulletin = {
      services: [
        { name: 'Météo-France', url: 'https://meteofrance.com/meteo-montagne' },
        {
          name: 'LWD Vorarlberg',
          url: 'https://warnung.vorarlberg.at/vtgdb/dist/index.html#//lwd_lagebericht_en.html',
        },
      ],
      uncovered: true,
      failed: false,
    }
    for (const words of [text(), text({ name: long, notes, bulletin })]) {
      const { written, panel } = drawn(profile([null, 33], { missingElevation: true }), words)
      expect(panel.map.height).toBeGreaterThanOrEqual(MIN_MAP_HEIGHT)
      for (const { x, y, words: said, size, right } of written) {
        // Half as wide as tall on this canvas; the badges, a letter or two, are centred.
        if (!right && said.length > 3) {
          expect(x + (said.length * size) / 2).toBeLessThanOrEqual(CARD.width)
        }
        expect(x).toBeLessThan(CARD.width)
        expect(y).toBeLessThan(CARD.height)
      }
      // Nothing written over the map.
      const { top, height } = panel.map
      expect(written.filter((w) => w.y > top && w.y < top + height)).toEqual([])
    }
    expect(drawn(profile(), text({ name: long })).all).toContain('…')
  })
})
