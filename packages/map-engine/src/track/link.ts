/**
 * A line inside a link (spec 018): `#line=` and base64url, in the fragment so that no server gets
 * it. The bytes are: version, flags, the name, the parts and two bytes of check. A part is a run of
 * a segment drawn one way, solid or dashed: its flags, its number of points and, for each point,
 * how far it is from the one before, latitude then longitude, in 1e-5 degrees (about a metre).
 * There are no elevations: the terrain gives them.
 */
import { MAX_LATITUDE } from '../slope/core'
import { LINE_HASH } from '../views/address'
import type { Dashing } from './draw'
import { metresBetween } from './line'
import type { TrackLines, TrackPosition } from './track-layer'

export const LINK_MAX_LENGTH = 2000
/** Metres the line of a link may be from the one on screen, rounding included. */
export const LINK_MAX_DEVIATION = 10
export const LINK_MAX_POINTS = 1500
export const LINK_MAX_PARTS = 100
export const LINK_MAX_NAME = 60
/** Far more than a day on skis. It bounds the terrain that opening a link asks for. */
export const LINK_MAX_METRES = 300_000

const VERSION = 1
const SCALE = 1e5
/** What rounding to `SCALE` can move a point, in metres. */
const ROUNDING = 0.8
/** A stretch whose points are all this close to its chord is not split: repeated points cost nothing. */
const MIN_SPLIT = 0.1
const DRAWN = 1
const PATHS = 2
/** Points were left out to fit, here or in a link the line came from. */
const SIMPLIFIED = 4
const DASHED = 1
/** The part goes on from the last point of the one before, which it does not repeat. */
const CONTINUES = 2
/** Metres of a degree of latitude. */
const METRES = 111_195

export interface LinkedLine {
  name: string | null
  lines: TrackLines
  /** The dashed stretches of a drawn line. */
  dashes?: Dashing | undefined
  drawn: boolean
  /** Part of it follows paths. */
  paths: boolean
  /** Points were left out to fit it: a short steep part may be gone. */
  simplified: boolean
}

export interface LineToLink {
  lines: TrackLines
  /** The dashed stretches, each a run of the line's own points. */
  straight?: TrackLines | undefined
  drawn: boolean
  paths: boolean
  /** It already came simplified in a link. */
  simplified?: boolean | undefined
}

/** The link of a line, or none: it is longer than `LINK_MAX_METRES`, or it does not fit. */
export type LinkResult = { url: string; simplified: boolean } | { url: null; tooLong: boolean }

/** A name as text and nothing else: no control or direction characters, and not too long. */
export function cleanName(text: string): string | null {
  const clean = text
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    .trim()
  return [...clean].slice(0, LINK_MAX_NAME).join('').trim() || null
}

/** Longitude differences the short way round. */
const turn = (degrees: number) => degrees - 360 * Math.round(degrees / 360)

/** Metres from `p` to the straight line from `a` to `b`. */
function offLine(p: TrackPosition, a: TrackPosition, b: TrackPosition): number {
  const east = METRES * Math.cos((a[1] * Math.PI) / 180)
  const [px, py] = [turn(p[0] - a[0]) * east, (p[1] - a[1]) * METRES]
  const [bx, by] = [turn(b[0] - a[0]) * east, (b[1] - a[1]) * METRES]
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by || 1)))
  return Math.hypot(px - t * bx, py - t * by)
}

/**
 * Whether the line is one a link takes. A step across the antimeridian is not: the app walks a
 * stretch in degrees, so it would read the terrain all round the world.
 */
function withinReach(lines: TrackLines, most: number): boolean {
  let metres = 0
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1] as TrackPosition, line[i] as TrackPosition]
      if (Math.abs(wrapped(b[0]) - wrapped(a[0])) > 180) return false
      metres += metresBetween(a, b)
      if (metres > most) return false
    }
  }
  return true
}

/**
 * Douglas-Peucker worked out once: for each point, the tolerance from which it is dropped. A point
 * is never kept longer than the one that split its stretch, so any tolerance gives a line.
 */
function significance(points: TrackPosition[]): Float64Array {
  const out = new Float64Array(points.length)
  out[0] = out[points.length - 1] = Number.POSITIVE_INFINITY
  const stack: [number, number, number][] = [[0, points.length - 1, Number.POSITIVE_INFINITY]]
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [from, to, most] = next
    let far = -1
    let distance = -1
    for (let i = from + 1; i < to; i++) {
      const d = offLine(
        points[i] as TrackPosition,
        points[from] as TrackPosition,
        points[to] as TrackPosition,
      )
      if (d > distance) [far, distance] = [i, d]
    }
    if (distance <= MIN_SPLIT) continue
    out[far] = Math.min(distance, most)
    stack.push([from, far, out[far] as number], [far, to, out[far] as number])
  }
  return out
}

interface Part {
  flags: number
  points: TrackPosition[]
}

const edge = (a: TrackPosition, b: TrackPosition) => `${a[0]},${a[1]},${b[0]},${b[1]}`

/** Each segment cut where it turns from solid to dashed. */
function partsOf({ lines, straight = [] }: LineToLink): Part[] {
  const dashed = new Set(
    straight.flatMap((run) => run.slice(1).map((b, i) => edge(run[i] as TrackPosition, b))),
  )
  const parts: Part[] = []
  for (const line of lines) {
    let part: Part | undefined
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1] as TrackPosition
      const b = line[i] as TrackPosition
      const flags = dashed.has(edge(a, b)) ? DASHED : 0
      if (part && (part.flags & DASHED) === flags) part.points.push(b)
      else {
        part = { flags: part ? flags | CONTINUES : flags, points: [a, b] }
        parts.push(part)
      }
    }
  }
  return parts
}

/** A number of 0 or more, seven bits a byte, the lowest first. */
function write(out: number[], value: number) {
  let rest = value
  while (rest >= 128) {
    out.push((rest % 128) | 128)
    rest = Math.floor(rest / 128)
  }
  out.push(rest)
}
const writeSigned = (out: number[], value: number) =>
  write(out, value < 0 ? -2 * value - 1 : 2 * value)

/** FNV-1a, to tell a link that was cut or changed on its way. */
function check(bytes: ArrayLike<number>, length: number): [number, number] {
  let hash = 0x811c9dc5
  for (let i = 0; i < length; i++) hash = Math.imul(hash ^ (bytes[i] as number), 0x01000193) >>> 0
  return [(hash >>> 8) & 255, hash & 255]
}

const base64url = (bytes: number[]) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const wrapped = (lng: number) => (Math.abs(lng) <= 180 ? lng : turn(lng))

/** The payload of the parts with the points that pass `keep`, or null when they are too many. */
function pack(
  parts: (Part & { significance: Float64Array })[],
  tolerance: number,
  flags: number,
  name: Uint8Array,
): string | null {
  const out = [VERSION, tolerance > 0 ? flags | SIMPLIFIED : flags]
  write(out, name.length)
  out.push(...name)
  write(out, parts.length)
  let [lat, lng, count] = [0, 0, 0]
  for (const part of parts) {
    const kept = part.points.filter((_, i) => (part.significance[i] as number) > tolerance)
    const points = part.flags & CONTINUES ? kept.slice(1) : kept
    count += points.length
    if (count > LINK_MAX_POINTS) return null
    out.push(part.flags)
    write(out, points.length)
    for (const p of points) {
      const [y, x] = [Math.round(p[1] * SCALE), Math.round(wrapped(p[0]) * SCALE)]
      writeSigned(out, y - lat)
      writeSigned(out, x - lng)
      ;[lat, lng] = [y, x]
    }
  }
  out.push(...check(out, out.length))
  return base64url(out)
}

/**
 * Takes a line and gives what makes its link for a name, or no name: the address `base` and the
 * line, as close to it as fits. A line is never moved further than `LINK_MAX_DEVIATION` to make a
 * link of it.
 */
export function prepareLink(line: LineToLink, base: string): (name?: string) => LinkResult {
  if (!withinReach(line.lines, LINK_MAX_METRES)) return () => ({ url: null, tooLong: true })
  const parts = partsOf(line).map((part) => ({ ...part, significance: significance(part.points) }))
  const flags =
    (line.drawn ? DRAWN : 0) | (line.paths ? PATHS : 0) | (line.simplified ? SIMPLIFIED : 0)
  const room = LINK_MAX_LENGTH - base.length - LINE_HASH.length
  const none: LinkResult = { url: null, tooLong: false }
  return (name = '') => {
    if (parts.length === 0 || parts.length > LINK_MAX_PARTS) return none
    const bytes = new TextEncoder().encode(cleanName(name) ?? '')
    const fits = (tolerance: number) => {
      const payload = pack(parts, tolerance, flags, bytes)
      return payload !== null && payload.length <= room ? { payload, tolerance } : null
    }
    let best = fits(0)
    if (best === null) {
      let [low, high] = [0, LINK_MAX_DEVIATION - ROUNDING]
      best = fits(high)
      if (best === null) return none
      // The least simplified line that fits, to some millimetres.
      for (let step = 0; step < 12; step++) {
        const middle = (low + high) / 2
        const found = fits(middle)
        if (found === null) low = middle
        else [best, high] = [found, middle]
      }
    }
    return {
      url: `${base}${LINE_HASH}${best.payload}`,
      simplified: best.tolerance > 0 || line.simplified === true,
    }
  }
}

/** The bytes of a payload, read in order. Running past them is an error. */
function reader(bytes: Uint8Array, end: number) {
  let at = 0
  const byte = () => {
    if (at >= end) throw new RangeError('The link ends too soon')
    return bytes[at++] as number
  }
  const number = () => {
    let value = 0
    // Five bytes hold more than any number of a link.
    for (let shift = 0; shift < 35; shift += 7) {
      const b = byte()
      value += (b & 127) * 2 ** shift
      if (b < 128) return value
    }
    throw new RangeError('A number of the link does not end')
  }
  const signed = () => {
    const value = number()
    return value % 2 ? -(value + 1) / 2 : value / 2
  }
  const take = (length: number) => {
    if (length > end - at) throw new RangeError('The link ends too soon')
    at += length
    return bytes.subarray(at - length, at)
  }
  return { byte, number, signed, take, done: () => at === end }
}

function unpack(bytes: Uint8Array): LinkedLine | null {
  const end = bytes.length - 2
  const [a, b] = check(bytes, end)
  if (end < 0 || bytes[end] !== a || bytes[end + 1] !== b) return null
  const from = reader(bytes, end)
  if (from.byte() !== VERSION) return null
  const flags = from.byte()
  const length = from.number()
  // Four bytes at most for each character.
  if (length > LINK_MAX_NAME * 4) return null
  const name = cleanName(new TextDecoder('utf-8', { fatal: true }).decode(from.take(length)))
  const parts = from.number()
  if (parts < 1 || parts > LINK_MAX_PARTS) return null

  const lines: TrackLines = []
  const solid: TrackLines = []
  const straight: TrackLines = []
  let [lat, lng, count] = [0, 0, 0]
  for (let i = 0; i < parts; i++) {
    const kind = from.byte()
    const points = from.number()
    count += points
    if (kind > (DASHED | CONTINUES) || count > LINK_MAX_POINTS) return null
    const last = lines.at(-1)?.at(-1)
    if (kind & CONTINUES && !last) return null
    const run: TrackPosition[] = kind & CONTINUES && last ? [last] : []
    for (let k = 0; k < points; k++) {
      lat += from.signed()
      lng += from.signed()
      if (Math.abs(lat) > MAX_LATITUDE * SCALE || Math.abs(lng) > 180 * SCALE) return null
      run.push([lng / SCALE, lat / SCALE])
    }
    if (run.length < 2) return null
    if (kind & CONTINUES) for (const p of run.slice(1)) lines.at(-1)?.push(p)
    else lines.push([...run])
    const into = kind & DASHED ? straight : solid
    into.push(run)
  }
  // Rounding can add a little to a line that was right at the limit.
  if (!from.done() || !withinReach(lines, LINK_MAX_METRES + 2 * ROUNDING * LINK_MAX_POINTS)) {
    return null
  }
  return {
    name,
    lines,
    dashes: straight.length > 0 ? { solid, straight } : undefined,
    drawn: (flags & DRAWN) !== 0,
    paths: (flags & PATHS) !== 0,
    simplified: (flags & SIMPLIFIED) !== 0,
  }
}

/** The line of the payload of a link, or null for one that cannot be read. Never throws. */
export function readLink(payload: string): LinkedLine | null {
  if (payload.length > LINK_MAX_LENGTH || !/^[A-Za-z0-9_-]+$/.test(payload)) return null
  try {
    const text = atob(payload.replaceAll('-', '+').replaceAll('_', '/'))
    return unpack(Uint8Array.from(text, (c) => c.charCodeAt(0)))
  } catch {
    // Cut short, or not the text of a link: one answer for all of it.
    return null
  }
}
