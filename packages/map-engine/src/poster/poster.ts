/**
 * What is written on the poster, under and over the scene. It is printed and given away, so it
 * carries its notes and sources. Pure functions over a 2D canvas, in the pixels of `POSTER`.
 */
import { grafit } from '@ubac/design-tokens'
import { servicesIn } from '../aerial/area'
import { AERIAL_MIN_ZOOM } from '../aerial/services'
import { between, metresBetween } from '../track/line'
import { type LineProfile, steepestColumn } from '../track/profile'
import type { TrackLines, TrackPosition } from '../track/track-layer'
import { type Canvas2D, degreesText, hatch, LEGEND, metres, swatch, wrap } from '../video/canvas'
import { NO_DATA_COLOUR, slopeColour } from '../video/line-paint'

/** 3:4, about 300 dpi on a 20 x 27 cm print. */
export const POSTER = { width: 2400, height: 3200 } as const
/** Screen points of the map drawn under the whole poster, for each pixel ratio 2. */
const FULL_WIDTH = POSTER.width / 2
/** The sizes tried in turn, until the graphics chip can draw one. */
export const POSTER_WIDTHS = [FULL_WIDTH, 900, 600] as const

export interface PosterText {
  /** Both as typed: empty for none. */
  name: string
  date: string
  /** The notes of the app about slope and lines, first the most important. */
  notes: readonly string[]
  credit: string
  /** The font families, as CSS writes them: words, and figures. */
  font: string
  mono: string
}

export type PosterCanvas = Canvas2D & Pick<CanvasRenderingContext2D, 'drawImage'>

const MARGIN = 130
const RIGHT = POSTER.width - MARGIN
const WIDE = RIGHT - MARGIN
/** The brand mark, as wide and tall as its file. */
export const LOGO = { width: 351, height: 90 } as const
/** The scene fades into the panel over this height. */
const FADE = 220
const NAME = { size: 112, line: 128 }
const DATE = { size: 56, line: 76 }
const FIGURE = { label: 44, value: 88, height: 190 }
const NOTE = { size: 46, line: 62 }
const SMALL = { size: 40, line: 54 }
const CREDIT = { size: 34, line: 46 }
const GAP = 56
const PAD = { top: 40, bottom: 90 }

/** The figures of the line: distance, metres down, highest and lowest. */
export function posterFigures({ summary }: LineProfile): [label: string, value: string][] {
  const of = (value: number | null) => (value === null ? 'No data' : metres(value))
  return [
    ['Distance', `${(summary.distance / 1000).toFixed(1)} km`],
    ['Descent', of(summary.descent)],
    ['Highest', of(summary.highest)],
    ['Lowest', of(summary.lowest)],
  ]
}

/** What is said of the photo where the picture has none; empty when the whole view has it. */
export function photoNotice(zoom: number, outline: readonly (readonly [number, number])[]) {
  // Under this zoom the map draws no photo, whatever the services have there.
  if (zoom < AERIAL_MIN_ZOOM) return 'No aerial photo here: the view is too wide for it.'
  const bare = outline.filter((point) => servicesIn([point, point, point]).length === 0)
  if (bare.length === 0) return ''
  return bare.length === outline.length
    ? 'No aerial photo here.'
    : 'No aerial photo for part of this view.'
}

/** Points along the line no further apart than `every` metres, to keep names off all of it. */
export function pointsAlong(lines: TrackLines, every: number): [number, number][] {
  return lines.flatMap((line) =>
    line.flatMap((position, i): [number, number][] => {
      const previous = line[i - 1] as TrackPosition | undefined
      if (!previous) return [[position[0], position[1]]]
      const parts = Math.max(1, Math.ceil(metresBetween(previous, position) / every))
      return Array.from({ length: parts }, (_, part) => {
        const [lng, lat] = between(previous, position, (part + 1) / parts)
        return [lng, lat]
      })
    }),
  )
}

interface Placed {
  /** From the top of the panel to here: a baseline, or the top of a box. */
  y: number
  draw: (top: number) => void
}

/**
 * Lays the panel out at the foot of the poster. `missing` says what of the scene is not there.
 * `height` is what the panel covers, so that the line is framed above it; `words` is all it says.
 */
export function posterPanel(
  g: PosterCanvas,
  profile: LineProfile,
  text: PosterText,
  missing: readonly string[] = [],
  logo?: CanvasImageSource,
) {
  const rows: Placed[] = []
  const words: string[] = []
  let y = PAD.top
  const setFont = (size: number, weight: 400 | 500 | 700, family = text.font) => {
    g.font = `${weight} ${size}px ${family}`
  }
  const lines = (value: string, size: number, weight: 400 | 700, most: number, wide = WIDE) => {
    setFont(size, weight)
    return wrap(value, wide, most, (part) => g.measureText(part).width)
  }
  const write = (
    value: string,
    x: number,
    at: number,
    size: number,
    weight: 400 | 500 | 700 = 400,
    soft = false,
    family = text.font,
  ) => {
    setFont(size, weight, family)
    g.fillStyle = soft ? grafit[200] : grafit[50]
    g.textAlign = 'left'
    g.fillText(value, x, at)
  }
  /** Lines of one paragraph, one under another. */
  const paragraph = (
    value: string,
    { size, line }: { size: number; line: number },
    { weight = 400 as 400 | 700, soft = false, most = 20, wide = WIDE } = {},
  ) => {
    if (!value) return
    words.push(value)
    for (const part of lines(value, size, weight, most, wide)) {
      y += line
      rows.push({ y, draw: (at) => write(part, MARGIN, at, size, weight, soft) })
    }
  }

  // The name and the date, with the brand mark across from them.
  const top = y
  const beside = WIDE - LOGO.width - GAP
  paragraph(text.name.trim(), NAME, { weight: 700, most: 2, wide: beside })
  paragraph(text.date.trim(), DATE, { soft: true, most: 1, wide: beside })
  const titled = y > top
  words.push('Ubac')
  rows.push({
    y: top + 36,
    draw: (at) => {
      const x = titled ? RIGHT - LOGO.width : MARGIN
      if (logo) g.drawImage(logo, x, at, LOGO.width, LOGO.height)
    },
  })
  y = Math.max(y, top + 36 + LOGO.height) + GAP

  // The figures, in columns.
  posterFigures(profile).forEach(([label, value], i) => {
    words.push(`${label} ${value}`)
    const x = MARGIN + (i * WIDE) / 4
    rows.push({
      y: y + FIGURE.label,
      draw: (at) => write(label, x, at, FIGURE.label, 400, true),
    })
    rows.push({
      y: y + FIGURE.height - 40,
      draw: (at) => write(value, x, at, FIGURE.value, 500, false, text.mono),
    })
  })
  y += FIGURE.height

  // The steepest of the whole line: the view can hide it, the figure cannot.
  const { columns } = profile
  const steepest = steepestColumn(columns, 0, profile.summary.distance)
  const degrees = steepest ? degreesText(steepest.slope, steepest.incomplete) : 'No data'
  const steepestLabel = 'Steepest on the line, estimated'
  words.push(`${steepestLabel} ${degrees}`)
  const figureAt = y + FIGURE.height - 40
  rows.push({
    y: y + FIGURE.label,
    draw: (at) => write(steepestLabel, MARGIN, at, FIGURE.label, 400, true),
  })
  rows.push({
    y: figureAt,
    draw: (at) => {
      const top = at - 70
      if (steepest) swatch(g, slopeColour(steepest.slope), MARGIN, top, [26, 78], 13)
      else hatch(g, [[MARGIN, top, 26, 78]])
      write(degrees, MARGIN + 54, at, FIGURE.value, 500, false, text.mono)
    },
  })
  y += FIGURE.height

  // The key of the line's colours, and what is said of them.
  const unknown = columns.some((c) => c.slope === null || c.elevation === null || c.incomplete)
  paragraph('Line colours: terrain slope, estimated', SMALL, { soft: true })
  y += 30
  const keys: { label: string; colour: string }[] = LEGEND.map(([label, from]) => ({
    label,
    colour: slopeColour(from),
  }))
  if (unknown) keys.push({ label: 'No data', colour: NO_DATA_COLOUR })
  setFont(SMALL.size, 400)
  let x = MARGIN
  /** Inside the first swatch, which is never dark: a canvas that drew nothing is. */
  const sample: [number, number] = [MARGIN + 22, y + 22]
  for (const { label, colour } of keys) {
    words.push(label)
    const wide = 62 + g.measureText(label).width
    const at = x
    rows.push({
      y,
      draw: (from) => {
        swatch(g, colour, at, from, [44, 44], 10)
        if (label === 'No data') hatch(g, [[at, from, 44, 44]])
        write(label, at + 62, from + 36, SMALL.size)
      },
    })
    x += wide + 44
  }
  y += 44 + 20
  const [first = '', ...rest] = text.notes
  paragraph(first, NOTE, { weight: 700 })
  paragraph(
    [
      ...rest,
      profile.missingElevation ? 'Descent and heights leave out the part with no data.' : '',
      unknown ? 'Dark parts of the line have no slope data.' : '',
      // A still picture has one point of view: a steep stretch can be out of it.
      'Terrain can hide parts of the line, also the steepest.',
    ]
      .filter(Boolean)
      .map((note) => (note.endsWith('.') ? note : `${note}.`))
      .join(' '),
    SMALL,
  )
  // What the scene lacks is said, never left blank without a word (constitution I).
  paragraph(missing.join(' '), SMALL, { weight: 700 })
  y += GAP - 20
  paragraph(text.credit, CREDIT, { soft: true })

  const height = y + PAD.bottom
  return {
    height: height + FADE / 2,
    words,
    /** A pixel of the poster that is light once the panel is drawn. */
    sample: [sample[0], POSTER.height - height + sample[1]] as const,
    draw() {
      const from = POSTER.height - height
      const fade = g.createLinearGradient(0, from - FADE, 0, from)
      fade.addColorStop(0, 'rgba(14,15,18,0)')
      fade.addColorStop(1, grafit[950])
      g.fillStyle = fade
      g.fillRect(0, from - FADE, POSTER.width, FADE)
      g.fillStyle = grafit[950]
      g.fillRect(0, from, POSTER.width, height)
      for (const row of rows) row.draw(from + row.y)
    },
  }
}
