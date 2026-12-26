/** What is written over each frame of the video. It travels without the app, so it carries the notes and the sources too. */
import { grafit } from '@ubac/design-tokens'
import type { Aspect } from '../bulletin/read'
import { aspectSector } from '../slope/filter'
import { formatSlope } from '../slope/point'
import type { LineProfile } from '../track/profile'
import { steepestColumn } from '../track/terrain'
import { dropAlong } from './figures'
import { columnColour, slopeColour } from './line-paint'
import { shareAt, type Timing, VIDEO } from './path'

/** The part of a 2D canvas the panel uses. */
export type Canvas2D = Pick<
  CanvasRenderingContext2D,
  | 'arc'
  | 'beginPath'
  | 'clip'
  | 'createLinearGradient'
  | 'fill'
  | 'fillRect'
  | 'fillStyle'
  | 'fillText'
  | 'font'
  | 'globalAlpha'
  | 'lineTo'
  | 'lineWidth'
  | 'measureText'
  | 'moveTo'
  | 'rect'
  | 'restore'
  | 'roundRect'
  | 'save'
  | 'stroke'
  | 'strokeStyle'
  | 'textAlign'
>

export interface PanelText {
  /** The font family, as CSS writes it. */
  font: string
  /** Null for a line with none. */
  name: string | null
  /** The notes of the app about slope and lines, first the most important. */
  notes: readonly string[]
  credit: string
}

/** Metres with a thin gap for the thousands, which no country reads as decimals. */
const metres = (value: number) =>
  `${String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, '\u202f')} m`

/** A figure changes about four times a second: faster it cannot be read. */
const HELD_SECONDS = 7 / 30

const LEFT = 70
const RIGHT = VIDEO.width - LEFT
const NAME_Y = 130
const NAME_LINE = 66
const LABEL_Y = 1260
const FIGURE_Y = 1400
const CHART = { top: 1446, bottom: 1594 }
const LEGEND_Y = 1648
const NOTES_Y = 1700
const NOTE_LINE = 40
const CREDIT_LINE = 26
/** The credit ends here. The rest goes up when it and the notes need more room. */
const CREDIT_BOTTOM = VIDEO.height - 28

/** Between two lines of the hatch. */
const HATCH = 12

/** Dark enough for white text over snow: from no shade to this one between the two heights. */
const SHADE = 0.88
const BOTTOM_SHADE = { from: 990, to: 1210 }
const TOP_FADE = 190
/**
 * What the shade is at a height of the frame, 0 to 1. `top`: how far down the text at the top
 * goes; `up`: how much higher than usual the panel starts. */
function shadeAt(y: number, top: number, up: number): number {
  const part = (from: number, to: number) => Math.min(1, Math.max(0, (y - from) / (to - from)))
  const above = top > 0 ? 1 - part(top, top + TOP_FADE) : 0
  return SHADE * Math.max(part(BOTTOM_SHADE.from - up, BOTTOM_SHADE.to - up), above)
}

export const TEXT_COLOURS = { strong: grafit[50], soft: grafit[200] }

/** The classes in the words of the slope legend, with the slope each colour starts at. */
const LEGEND = [
  ['Under 30°', 0],
  ['30–35°', 30],
  ['35–40°', 35],
  ['40–45°', 40],
  ['45° and over', 45],
] as const

/** The text in as many lines as it needs, up to `most`; the last one says when there was more. */
export function wrap(
  text: string,
  width: number,
  most: number,
  measure: (text: string) => number,
): string[] {
  const lines: string[] = []
  let left = text.trim().replace(/\s+/g, ' ')
  while (left && lines.length < most) {
    const last = lines.length === most - 1
    if (measure(left) <= width) return [...lines, left]
    let end = left.length
    while (end > 1 && measure(left.slice(0, end) + (last ? '…' : '')) > width) end--
    if (last) return [...lines, `${left.slice(0, end).trimEnd()}…`]
    const space = left.lastIndexOf(' ', end)
    if (space > 0) end = space
    lines.push(left.slice(0, end))
    left = left.slice(end).trimStart()
  }
  return lines
}

export interface FrameFigures {
  end: boolean
  /** Null is no data. */
  slope: number | null
  /** Part of the stretch has no data, and could be steeper. */
  incomplete: boolean
  faces: Aspect | null
  drop: number | null
  elevation: number | null
}

/** What each frame says of the ground: held for some frames, always the steepest they pass. */
export function frameFigures(profile: LineProfile, timing: Timing) {
  const { columns, summary } = profile
  const drop = dropAlong(columns, summary.descent)
  const held = Math.max(1, Math.round(HELD_SECONDS * timing.fps))
  return (frame: number): FrameFigures => {
    const share = shareAt(frame, timing)
    const end = share === 1
    const first = Math.floor(frame / held) * held
    const [from, to] = end
      ? [0, summary.distance]
      : [first, first + held].map((f) => shareAt(f, timing) * summary.distance)
    const steepest = steepestColumn(columns, from as number, to as number)
    const at = share * summary.distance
    const here = columns.find((column) => at < column.to) ?? columns.at(-1)
    return {
      end,
      slope: steepest?.slope ?? null,
      incomplete: steepest?.incomplete ?? false,
      faces: steepest?.aspect == null ? null : aspectSector(steepest.aspect),
      drop: end ? summary.descent : drop(at),
      elevation: here?.elevation ?? null,
    }
  }
}

/** Draws the panel over a frame that already has the map. `missing`: what of the map could not be loaded. */
export function panelPainter(
  g: Canvas2D,
  profile: LineProfile,
  text: PanelText,
  timing: Timing = VIDEO,
): (frame: number, missing?: string) => void {
  const { width, height } = VIDEO
  const { columns, summary } = profile
  const figures = frameFigures(profile, timing)
  const heights = columns.flatMap((c) => (c.elevation === null ? [] : [c.elevation]))
  const low = Math.min(...heights)
  const span = Math.max(1, Math.max(...heights) - low)
  const x = (distance: number) => LEFT + (distance / summary.distance) * (RIGHT - LEFT)
  const y = (elevation: number) =>
    CHART.bottom - up - 20 - ((elevation - low) / span) * (CHART.bottom - 20 - CHART.top)

  const setFont = (size: number, weight: 400 | 700) => {
    g.font = `${weight} ${size}px ${text.font}`
  }
  const write = (
    words: string,
    at: { x: number; y: number },
    size: number,
    { weight = 400, soft = false, right = false }: Style = {},
  ) => {
    setFont(size, weight)
    g.fillStyle = soft ? TEXT_COLOURS.soft : TEXT_COLOURS.strong
    g.textAlign = right ? 'right' : 'left'
    g.fillText(words, at.x, at.y)
    return g.measureText(words).width
  }
  const swatch = (colour: string, left: number, top: number, size: [number, number], r: number) => {
    g.fillStyle = colour
    g.beginPath()
    g.roundRect(left, top, ...size, r)
    g.fill()
  }
  /** What is not known could be steeper: hatched, as in the chart of the app. */
  const hatch = (boxes: [left: number, top: number, wide: number, high: number][]) => {
    g.save()
    g.beginPath()
    for (const box of boxes) g.rect(...box)
    g.clip()
    g.beginPath()
    for (const [left, top, wide, high] of boxes) {
      for (let at = left - (left % HATCH) - high; at < left + wide; at += HATCH) {
        g.moveTo(at, top + high)
        g.lineTo(at + high, top)
      }
    }
    g.lineWidth = 3
    g.strokeStyle = grafit[300]
    g.stroke()
    g.restore()
  }
  const wrapped = (words: string, size: number, weight: 400 | 700, most: number) => {
    setFont(size, weight)
    return wrap(words, RIGHT - LEFT, most, (part) => g.measureText(part).width)
  }

  const nameLines = text.name ? wrapped(text.name, 56, 700, 2) : []
  const notes = profile.missingElevation
    ? [...text.notes, 'The drop leaves out the part with no data.']
    : text.notes
  const noteLines = notes.flatMap((note, i) =>
    wrapped(note, 32, i === 0 ? 700 : 400, 2).map((words) => ({ words, first: i === 0 })),
  )
  const creditLines = wrapped(text.credit, 22, 400, Number.POSITIVE_INFINITY)
  const creditTop = CREDIT_BOTTOM - (creditLines.length - 1) * CREDIT_LINE
  const up = Math.max(0, NOTES_Y + noteLines.length * NOTE_LINE - creditTop)
  const unknown = columns.filter((c) => c.slope === null || c.elevation === null || c.incomplete)

  /** The name with what is missing under it, and the shade both need. */
  const topOf = (missing: string) => {
    const lines = missing ? wrapped(missing, 32, 400, 1) : []
    const at = NAME_Y - 10 + nameLines.length * NAME_LINE
    const end = missing ? at + 20 : at - NAME_LINE + 30
    const top = nameLines.length + lines.length > 0 ? end : 0
    const shade = g.createLinearGradient(0, 0, 0, height)
    for (const stop of [
      0,
      top,
      top + TOP_FADE,
      BOTTOM_SHADE.from - up,
      BOTTOM_SHADE.to - up,
      height,
    ]) {
      shade.addColorStop(stop / height, `rgba(14,15,18,${shadeAt(stop, top, up)})`)
    }
    return { missing, lines, at, shade }
  }
  let head = topOf('')

  return (frame, missing = '') => {
    if (missing !== head.missing) head = topOf(missing)
    const now = figures(frame)
    const at = shareAt(frame, timing) * summary.distance
    g.fillStyle = head.shade
    g.fillRect(0, 0, width, height)
    nameLines.forEach((words, i) => {
      write(words, { x: LEFT, y: NAME_Y + i * NAME_LINE }, 56, { weight: 700 })
    })
    for (const words of head.lines) {
      write(words, { x: LEFT, y: head.at }, 32)
    }

    write(
      now.end ? 'Steepest on the line, estimated' : 'Estimated terrain slope',
      { x: LEFT, y: LABEL_Y - up },
      34,
      {
        soft: true,
      },
    )
    if (now.slope === null) {
      hatch([[LEFT, FIGURE_Y - 108 - up, 26, 112]])
      write('No data', { x: LEFT + 50, y: FIGURE_Y - up }, 74, { weight: 700 })
    } else {
      swatch(slopeColour(now.slope), LEFT, FIGURE_Y - 108 - up, [26, 112], 13)
      const degrees = `${now.incomplete ? '≥ ' : ''}${formatSlope(now.slope, 0)}°`
      const wide = write(degrees, { x: LEFT + 50, y: FIGURE_Y - up }, 150, { weight: 700 })
      if (now.faces) {
        const left = LEFT + 50 + wide + 26
        write('Faces', { x: left, y: FIGURE_Y - 78 - up }, 34, { soft: true })
        write(now.faces, { x: left, y: FIGURE_Y - up }, 74, { weight: 700 })
      }
    }

    write(now.end ? 'Total drop' : 'Drop', { x: RIGHT, y: LABEL_Y - up }, 34, {
      soft: true,
      right: true,
    })
    const drop = now.drop === null ? 'No data' : metres(now.drop)
    write(drop, { x: RIGHT, y: FIGURE_Y - 64 - up }, 74, { weight: 700, right: true })
    const under = now.end
      ? `${(summary.distance / 1000).toFixed(1)} km`
      : now.elevation === null
        ? ''
        : `at ${metres(now.elevation)}`
    write(under, { x: RIGHT, y: FIGURE_Y - up }, 40, { soft: true, right: true })

    for (const column of columns) {
      if (column.slope === null || column.elevation === null) continue
      g.globalAlpha = column.from <= at ? 1 : 0.35
      g.fillStyle = columnColour(column)
      const top = y(column.elevation)
      g.fillRect(x(column.from), top, x(column.to) - x(column.from) + 0.6, CHART.bottom - up - top)
    }
    g.globalAlpha = 1
    const chart = CHART.bottom - CHART.top
    hatch(unknown.map((c) => [x(c.from), CHART.top - up, x(c.to) - x(c.from), chart]))
    if (now.elevation !== null) {
      g.beginPath()
      g.arc(x(at), y(now.elevation), 13, 0, 7)
      g.fillStyle = TEXT_COLOURS.strong
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = grafit[950]
      g.stroke()
    }

    let left = LEFT
    for (const [words, from] of LEGEND) {
      swatch(slopeColour(from), left, LEGEND_Y - 23 - up, [24, 24], 6)
      left += 30 + write(words, { x: left + 30, y: LEGEND_Y - up }, 26) + 20
    }
    if (unknown.length > 0) {
      hatch([[left, LEGEND_Y - 23 - up, 24, 24]])
      write('No data', { x: left + 30, y: LEGEND_Y - up }, 26)
    }
    noteLines.forEach(({ words, first }, i) => {
      const line = NOTES_Y - up + i * NOTE_LINE
      write(words, { x: LEFT, y: line }, 32, { weight: first ? 700 : 400 })
    })
    creditLines.forEach((words, i) => {
      write(words, { x: LEFT, y: creditTop + i * CREDIT_LINE }, 22, { soft: true })
    })
  }
}

interface Style {
  weight?: 400 | 700
  soft?: boolean
  right?: boolean
}
