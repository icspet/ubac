/** What is drawn alike on the video and on the poster. */
import { grafit } from '@ubac/design-tokens'
import { formatSlope } from '../slope/point'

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

/** Metres with a thin gap for the thousands, which no country reads as decimals. */
export const metres = (value: number) =>
  `${String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, '\u202f')} m`

/** A terrain slope in whole degrees; "≥" where a part with no data could be steeper. */
export const degreesText = (slope: number, incomplete: boolean) =>
  `${incomplete ? '≥ ' : ''}${formatSlope(slope, 0)}°`

/** The classes in the words of the slope legend, with the slope each colour starts at. */
export const LEGEND = [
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

/** Between two lines of the hatch. */
const HATCH = 12

export function swatch(
  g: Canvas2D,
  colour: string,
  left: number,
  top: number,
  size: [number, number],
  r: number,
) {
  g.fillStyle = colour
  g.beginPath()
  g.roundRect(left, top, ...size, r)
  g.fill()
}

/** What is not known could be steeper: hatched, as in the chart of the app. */
export function hatch(
  g: Canvas2D,
  boxes: [left: number, top: number, wide: number, high: number][],
) {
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
