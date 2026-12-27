/**
 * The pocket card: a picture of a line to look at on the mountain without coverage (spec 018). It
 * leaves the app, so it carries its notes, its sources and where the bulletin is. Pure functions
 * over a 2D canvas, in the pixels of `CARD`.
 * `@ubac/map-engine/card`: kept out of the root entry, so the app loads it when a card is made.
 */
import { blau, grafit, risc } from '@ubac/design-tokens'
import { EAWS_URL, SERVICES, serviceOf } from '../bulletin/services'
import { pointFigures } from '../slope/point'
import { formatReadingElevation } from '../slope/readout'
import {
  FILE_ELEVATION_GAP,
  formatDistance,
  steepestText,
  TERRAIN_ELEVATION_GAP,
  TERRAIN_FAILED,
  TERRAIN_GAP,
} from '../track/format'
import type { KeyPoint, LineProfile, ProfileColumn } from '../track/profile'
import { columnClass } from '../track/steep'
import { steepestColumn } from '../track/terrain'
import { type Canvas2D, hatch, LEGEND, swatch, wrap } from '../video/canvas'

export const CARD = { width: 1080, height: 1920 } as const
/** The map keeps at least this, however much has to be written. */
export const MIN_MAP_HEIGHT = 400
/** The text is made smaller, a step at a time, until the map has its height. */
const SCALES = [1, 0.94, 0.88, 0.82, 0.76, 0.7]

const MARGIN = 40
const RIGHT = CARD.width - MARGIN
const WIDE = RIGHT - MARGIN
const BADGE = 26
const CHART_HEIGHT = 200
/** The third column is wider than the others: the steepest slope says its place too. */
const FIGURE_COLUMN = 300
/** From a mark's place to its badge, on the map: clear of the line. */
export const LEADER = 58
/** Marks closer than this share one badge. */
export const BADGE_GAP = BADGE * 2

export type CardCanvas = Canvas2D

export interface CardBulletin {
  services: { name: string; url: string }[]
  /** Part of the line, or all of it, is in no region with a service known here. */
  uncovered: boolean
  /** The regions could not be read. */
  failed: boolean
}

export interface CardText {
  /** Empty for none. */
  name: string
  date: string
  /** Who made the line, as far as it is known. */
  origin: string
  /** The notes of the app about slope and lines, first the most important. */
  notes: readonly string[]
  bulletin: CardBulletin
  credit: string
  /** The font families, as CSS writes them: words, and figures. */
  font: string
  mono: string
}

/** The services of the regions of each point, once each, in the order of the line. */
export function servicesAlong(regions: readonly (readonly string[])[]) {
  const byUrl = new Map<string, Set<string>>()
  let uncovered = false
  for (const here of regions) {
    let known = false
    for (const region of here) {
      const service = SERVICES[serviceOf(region) ?? '']
      if (!service) continue
      known = true
      const names = byUrl.get(service.url) ?? new Set<string>()
      byUrl.set(service.url, names.add(service.name))
    }
    uncovered ||= !known
  }
  const services = [...byUrl].map(([url, names]) => ({ name: [...names].join(', '), url }))
  return { services, uncovered }
}

/** What is said of the bulletin, a line each. Never only its title. */
export function bulletinLines({ services, uncovered, failed }: CardBulletin): string[] {
  const title = 'Official avalanche bulletin'
  if (failed) {
    return [title, 'Ubac could not check which warning region this line is in.', EAWS_URL]
  }
  const known = services.flatMap(({ name, url }) => [name, url])
  if (known.length === 0) {
    return [title, 'No avalanche bulletin known to Ubac for this place.']
  }
  return [
    title,
    ...known,
    ...(uncovered ? ['No avalanche bulletin known to Ubac for part of the line.'] : []),
  ]
}

const NO_DATA = 'No data'
const heightOf = (value: number | null) =>
  value === null ? NO_DATA : formatReadingElevation(value)

/** The figures of the line panel, written as it writes them. */
export function cardFigures({ summary }: LineProfile): [label: string, value: string][] {
  return [
    ['Distance', formatDistance(summary.distance)],
    ['Ascent', heightOf(summary.ascent)],
    ['Descent', heightOf(summary.descent)],
    ['Highest', heightOf(summary.highest)],
    ['Lowest', heightOf(summary.lowest)],
  ]
}

const KEYS = [
  ['S', 'Start', 'start'],
  ['E', 'End', 'end'],
  ['H', 'Highest', 'highest'],
  ['L', 'Lowest', 'lowest'],
] as const

/** The key points that are known, with their letters. */
export const keyPointsOf = ({ points }: LineProfile) =>
  KEYS.flatMap(([letter, label, key]) => {
    const point: KeyPoint | null = points[key]
    return point ? [{ letter, label, ...point }] : []
  })

export function keyRows(profile: LineProfile) {
  return keyPointsOf(profile).map((point) => ({
    letter: point.letter,
    label: point.label,
    elevation: heightOf(point.elevation),
    coords: pointFigures(point).join(', '),
  }))
}

export interface Mark {
  letters: string
  x: number
  y: number
  /** The place it names, where the badge stands aside from it. */
  at?: { x: number; y: number }
}

/** The mark with its badge to one side of the line, so that no stretch is hidden under it. */
export function besideLine(
  mark: Mark,
  line: readonly { x: number; y: number }[],
  leader = LEADER,
): Mark {
  const near = line.filter((p) => Math.hypot(p.x - mark.x, p.y - mark.y) < leader * 2)
  const mean = (of: (p: { x: number; y: number }) => number) =>
    near.reduce((sum, p) => sum + of(p), 0) / Math.max(1, near.length)
  let [dx, dy] = near.length ? [mark.x - mean((p) => p.x), mark.y - mean((p) => p.y)] : [0, 0]
  // In the middle of a straight stretch there is no side away from it: across it, then.
  if (Math.hypot(dx, dy) < 6) {
    const [first, last] = [near[0], near.at(-1)]
    ;[dx, dy] = first && last ? [first.y - last.y, last.x - first.x] : [0, -1]
  }
  const length = Math.hypot(dx, dy) || 1
  return {
    letters: mark.letters,
    x: mark.x + (dx / length) * leader,
    y: mark.y + (dy / length) * leader,
    at: { x: mark.x, y: mark.y },
  }
}

/** One badge for the marks closer than `gap` to each other, at the place of the first. */
export function groupMarks(
  marks: readonly { letter: string; x: number; y: number }[],
  gap = BADGE_GAP,
): Mark[] {
  const out: Mark[] = []
  for (const { letter, x, y } of marks) {
    const near = out.find((mark) => Math.hypot(mark.x - x, mark.y - y) < gap)
    if (near) near.letters += ` ${letter}`
    else out.push({ letters: letter, x, y })
  }
  return out
}

export function drawMarks(g: CardCanvas, marks: readonly Mark[], font: string) {
  for (const { letters, x, y, at } of marks) {
    if (at) {
      for (const [wide, colour] of [
        [8, grafit[950]],
        [3, grafit[50]],
      ] as const) {
        g.beginPath()
        g.moveTo(at.x, at.y)
        g.lineTo(x, y)
        g.lineWidth = wide
        g.strokeStyle = colour
        g.stroke()
      }
      g.beginPath()
      g.arc(at.x, at.y, 8, 0, 7)
      g.fillStyle = grafit[50]
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = grafit[950]
      g.stroke()
    }
    g.font = `700 32px ${font}`
    const wide = Math.max(BADGE * 2, g.measureText(letters).width + 28)
    // Kept inside the picture.
    const left = Math.min(CARD.width - wide - 4, Math.max(4, x - wide / 2))
    g.beginPath()
    g.roundRect(left, y - BADGE, wide, BADGE * 2, BADGE)
    g.fillStyle = grafit[50]
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = grafit[950]
    g.stroke()
    g.fillStyle = grafit[950]
    g.textAlign = 'center'
    g.fillText(letters, left + wide / 2, y + 11)
  }
}

/** The colours of the line on the map: blue under 30°, and no data is never that. */
function colourOf(column: ProfileColumn): string {
  const slope = columnClass(column)
  return slope === null ? grafit[950] : slope === 0 ? blau[400] : risc[slope]
}

/** The mark of no data on the map, light dots on dark. */
function dots(g: CardCanvas, x: number, y: number, wide: number, high: number) {
  g.fillStyle = grafit[950]
  g.fillRect(x, y, wide, high)
  g.fillStyle = grafit[200]
  for (let at = x + 6; at < x + wide; at += 14) {
    g.beginPath()
    g.arc(at, y + high / 2, 4, 0, 7)
    g.fill()
  }
}

/** The elevation along the line, coloured by the slope under it, with the key points. */
function chart(g: CardCanvas, profile: LineProfile, top: number, high: number, font: string) {
  const { columns, summary } = profile
  const points = keyPointsOf(profile)
  const heights = [...columns, ...points].flatMap((p) =>
    p.elevation === null ? [] : [p.elevation],
  )
  const low = Math.min(...heights)
  const span = Math.max(1, Math.max(...heights) - low)
  const floor = top + high
  const x = (distance: number) => MARGIN + (distance / summary.distance) * WIDE
  // The badges have a strip of their own over the chart, and the lowest point a foot of colour.
  const y = (elevation: number) =>
    floor - 20 - ((elevation - low) / span) * (high - 20 - BADGE * 2 - 12)
  g.fillStyle = grafit[900]
  g.fillRect(MARGIN, top, WIDE, high)
  for (const column of columns) {
    if (column.elevation === null) continue
    const from = y(column.elevation)
    g.fillStyle = colourOf(column)
    g.fillRect(x(column.from), from, x(column.to) - x(column.from) + 0.6, floor - from)
  }
  // What is not known is hatched over its whole height: it could be steeper, and higher.
  const unknown = columns.filter((c) => c.elevation === null || columnClass(c) === null)
  hatch(
    g,
    unknown.map((c) => [x(c.from), top, x(c.to) - x(c.from), high]),
  )
  const badges = groupMarks(
    points.map(({ letter, distance }) => ({ letter, x: x(distance), y: top + BADGE })),
  )
  drawMarks(
    g,
    badges.map((mark) => {
      const elevation = points.find((p) => p.letter === mark.letters[0])?.elevation ?? null
      return { ...mark, at: { x: mark.x, y: elevation === null ? floor : y(elevation) } }
    }),
    font,
  )
}

interface Row {
  /** From the top of its block. */
  y: number
  draw: (top: number) => void
}

/** The card at one size of its text: what is over the map, and what is under it. */
function layout(g: CardCanvas, profile: LineProfile, text: CardText, failed: boolean, k: number) {
  const words: string[] = []
  let rows: Row[] = []
  let y = 0
  const px = (size: number) => Math.round(size * k)
  const setFont = (size: number, weight: 400 | 500 | 700, family = text.font) => {
    g.font = `${weight} ${size}px ${family}`
  }
  const write = (
    value: string,
    x: number,
    at: number,
    size: number,
    { weight = 400, soft = false, right = false, family = text.font }: Style = {},
  ) => {
    setFont(size, weight, family)
    g.fillStyle = soft ? grafit[200] : grafit[50]
    g.textAlign = right ? 'right' : 'left'
    g.fillText(value, x, at)
  }
  /** Lines of one paragraph, one under another. */
  const paragraph = (
    value: string,
    size: number,
    { weight = 400 as 400 | 700, soft = false, most = 99 } = {},
  ) => {
    if (!value) return
    words.push(value)
    setFont(px(size), weight)
    for (const part of wrap(value, WIDE, most, (w) => g.measureText(w).width)) {
      y += px(size * 1.25)
      rows.push({ y, draw: (at) => write(part, MARGIN, at, px(size), { weight, soft }) })
    }
  }
  const row = (height: number, draw: (top: number) => void) => {
    rows.push({ y, draw })
    y += px(height)
  }

  y += px(16)
  paragraph(text.name.trim(), 60, { weight: 700, most: 2 })
  paragraph(`${text.date}. ${text.origin}`, 32, { soft: true })
  y += px(20)
  const head = { rows, height: y }
  rows = []
  y = px(20)

  row(CHART_HEIGHT + 20, (at) => chart(g, profile, at, px(CHART_HEIGHT), text.font))

  const column = (label: string, value: string, i: number) => {
    words.push(`${label} ${value}`)
    const x = MARGIN + i * FIGURE_COLUMN
    rows.push({ y: y + px(30), draw: (at) => write(label, x, at, px(30), { soft: true }) })
    rows.push({
      y: y + px(86),
      draw: (at) => write(value, x, at, px(54), { weight: 500, family: text.mono }),
    })
  }
  const figures = cardFigures(profile)
  for (const line of [figures.slice(0, 3), figures.slice(3)]) {
    line.forEach(([label, value], i) => {
      column(label, value, i)
    })
    y += px(100)
  }
  const steepest = steepestColumn(profile.columns, 0, profile.summary.distance)
  const value = steepest ? steepestText(steepest) : NO_DATA
  words.push(`Steepest, estimated ${value}`)
  const from = y - px(100)
  const third = MARGIN + 2 * FIGURE_COLUMN
  rows.push({
    y: from + px(30),
    draw: (at) => write('Steepest, estimated', third, at, px(30), { soft: true }),
  })
  rows.push({
    y: from + px(82),
    draw: (at) => {
      const top = at - px(36)
      if (steepest) swatch(g, colourOf(steepest), third, top, [14, px(44)], 7)
      else hatch(g, [[third, top, 14, px(44)]])
      // Smaller than the other figures, and smaller still where it would pass the margin.
      setFont(px(36), 500, text.mono)
      const fit = Math.min(1, (RIGHT - third - 24) / g.measureText(value).width)
      const size = Math.floor(px(36) * fit)
      write(value, third + 24, at, size, { weight: 500, family: text.mono })
    },
  })
  paragraph(
    `Elevation from the ${profile.elevationSource === 'file' ? 'file' : 'terrain data'}.`,
    28,
    { soft: true },
  )

  y += px(14)
  for (const { letter, label, elevation, coords } of keyRows(profile)) {
    words.push(`${letter} ${label} ${elevation} ${coords}`)
    rows.push({
      y: y + px(40),
      draw: (at) => {
        const size = px(36)
        write(letter, MARGIN, at, size, { weight: 700 })
        write(label, MARGIN + px(46), at, size)
        write(elevation, MARGIN + px(360), at, size, { right: true, family: text.mono })
        write(coords, RIGHT, at, size, { weight: 500, right: true, family: text.mono })
      },
    })
    y += px(50)
  }

  // The key of the colours of the line and of the chart.
  y += px(10)
  paragraph('Line colours: terrain slope, estimated', 28, { soft: true })
  const unknown = profile.columns.some((c) => columnClass(c) === null)
  const keys: { label: string; slope: number | null }[] = LEGEND.map(([label, slope]) => ({
    label,
    slope,
  }))
  if (unknown) keys.push({ label: NO_DATA, slope: null })
  words.push(...keys.map((key) => key.label))
  row(52, (at) => {
    let x = MARGIN
    const side = px(28)
    for (const { label, slope } of keys) {
      if (slope === null) {
        dots(g, x, at + 14, side, side)
        hatch(g, [[x + side, at + 14, side, side]])
        x += side
      } else {
        const colour = slope < 30 ? blau[400] : risc[slope as keyof typeof risc]
        swatch(g, colour, x, at + 14, [side, side], 6)
      }
      write(label, x + side + 8, at + 14 + side - 4, px(28))
      x += side + 8 + g.measureText(label).width + px(24)
    }
  })

  const [first = '', ...rest] = text.notes
  paragraph(first, 38, { weight: 700 })
  const gaps = [
    failed ? TERRAIN_FAILED : profile.missingTerrain ? TERRAIN_GAP : '',
    profile.missingElevation
      ? `${
          profile.elevationSource === 'file' ? FILE_ELEVATION_GAP : TERRAIN_ELEVATION_GAP
        } Highest and lowest are of the known part only.`
      : '',
  ]
  paragraph(gaps.filter(Boolean).join(' '), 32, { weight: 700 })
  paragraph(rest.map((note) => (note.endsWith('.') ? note : `${note}.`)).join(' '), 32)

  y += px(14)
  const [title = '', ...bulletin] = bulletinLines(text.bulletin)
  paragraph(title, 34, { weight: 700 })
  for (const line of bulletin) paragraph(line, 32)

  y += px(14)
  paragraph(text.credit, 24, { soft: true })
  y += px(20)
  const foot = { rows, height: y }
  return { head, foot, words, map: CARD.height - head.height - foot.height }
}

/** Lays the card out round the map, whose box it gives. `failed`: terrain that did not load. */
export function cardPanel(g: CardCanvas, profile: LineProfile, text: CardText, failed = false) {
  let fitted = layout(g, profile, text, failed, 1)
  for (const k of SCALES.slice(1)) {
    if (fitted.map >= MIN_MAP_HEIGHT) break
    fitted = layout(g, profile, text, failed, k)
  }
  const { head, foot, words } = fitted
  // Even, as the map is drawn at two pixels for each of its points.
  const height = Math.max(MIN_MAP_HEIGHT, fitted.map - (fitted.map % 2))
  const map = { top: head.height, height }
  return {
    map,
    words,
    draw() {
      g.fillStyle = grafit[950]
      g.fillRect(0, 0, CARD.width, map.top)
      g.fillRect(0, map.top + height, CARD.width, CARD.height - map.top - height)
      for (const row of head.rows) row.draw(row.y)
      for (const row of foot.rows) row.draw(map.top + height + row.y)
    },
  }
}

interface Style {
  weight?: 400 | 500 | 700
  soft?: boolean
  right?: boolean
  family?: string
}
