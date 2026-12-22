/**
 * A GPX reader of our own: `DOMParser` does not exist in a worker, and the file is untrusted.
 * One pass over the text, no backtracking, so the time grows with the size of the file and
 * nothing else. It reads only `trk`, `trkseg`, `trkpt`, `rte`, `rtept`, `ele` and the `name`
 * of a track or route. A DOCTYPE is skipped, so no entity a file declares is ever expanded.
 */

export interface TrackPoint {
  lng: number
  lat: number
  /** Metres, when the file has a number there. */
  ele?: number
}

export interface Track {
  /** Plain text from the file. Show it as text, never as HTML. */
  name: string | null
  /** Each with two points or more. Separate segments are never joined. */
  segments: TrackPoint[][]
}

export type GpxErrorReason = 'not-gpx' | 'no-line' | 'too-large'

/** The message is the reason alone: nothing from the file may end up in it. */
export class GpxError extends Error {
  readonly reason: GpxErrorReason

  constructor(reason: GpxErrorReason) {
    super(reason)
    this.name = 'GpxError'
    this.reason = reason
  }
}

/** A day of 8 hours at one point a second and 700 bytes a point. */
export const MAX_GPX_BYTES = 20 * 1024 * 1024
export const MAX_GPX_POINTS = 200_000

const MAX_DEPTH = 64
const MAX_NAME = 200
/** Raw characters kept of a `name` or `ele`, entities still encoded. */
const MAX_TEXT = 2000

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decode = (text: string) =>
  text.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (all, ref: string) => {
    if (ref[0] !== '#') return ENTITIES[ref] ?? all
    const code = ref[1] === 'x' ? Number.parseInt(ref.slice(2), 16) : Number(ref.slice(1))
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  })

const fail = (): never => {
  throw new GpxError('not-gpx')
}

const isSpace = (c: number) => c === 32 || c === 9 || c === 10 || c === 13

/** The index after `end`, searched from `from`. A file that stops before it is truncated. */
function after(text: string, end: string, from: number): number {
  const at = text.indexOf(end, from)
  return at === -1 ? fail() : at + end.length
}

/** Skips `<!DOCTYPE ...>`, with its internal subset, quoted values and comments. */
function skipDoctype(text: string, from: number): number {
  let depth = 0
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (c === '"' || c === "'") i = after(text, c, i + 1) - 1
    else if (c === '<' && text.startsWith('<!--', i)) i = after(text, '-->', i + 4) - 1
    else if (c === '[') depth++
    else if (c === ']') depth--
    else if (c === '>' && depth <= 0) return i + 1
  }
  return fail()
}

interface Tag {
  /** Without its namespace prefix. */
  name: string
  lat: string | undefined
  lon: string | undefined
  selfClosed: boolean
  end: number
}

const localName = (name: string) => name.slice(name.lastIndexOf(':') + 1)

/** Reads a start tag, `from` being just after its `<`. */
function startTag(text: string, from: number): Tag {
  let i = from
  const readName = () => {
    const start = i
    while (i < text.length) {
      const c = text.charCodeAt(i)
      // Blank, `/`, `>`, `=` or `<`.
      if (isSpace(c) || c === 47 || c === 62 || c === 61 || c === 60) break
      i++
    }
    return text.slice(start, i)
  }
  const skipSpace = () => {
    while (isSpace(text.charCodeAt(i))) i++
  }
  const tag: Tag = {
    name: localName(readName()),
    lat: undefined,
    lon: undefined,
    selfClosed: false,
    end: 0,
  }
  if (!tag.name) fail()
  for (;;) {
    skipSpace()
    if (text[i] === '>') break
    if (text.startsWith('/>', i)) {
      tag.selfClosed = true
      i++
      break
    }
    const attribute = readName()
    if (!attribute) fail()
    skipSpace()
    if (text[i] !== '=') continue
    i++
    skipSpace()
    const quote = text[i]
    if (quote !== '"' && quote !== "'") fail()
    const end = after(text, quote as string, i + 1)
    if (attribute === 'lat') tag.lat = text.slice(i + 1, end - 1)
    else if (attribute === 'lon') tag.lon = text.slice(i + 1, end - 1)
    i = end
  }
  tag.end = i + 1
  return tag
}

/** A finite number, or undefined: `Number` alone reads an empty value as 0. */
function numberFrom(value: string | undefined): number | undefined {
  if (value === undefined || value.length > 64 || !value.trim()) return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function pointFrom(tag: Tag): TrackPoint | null {
  const lat = numberFrom(tag.lat)
  const lng = numberFrom(tag.lon)
  if (lat === undefined || lng === undefined) return null
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lng, lat } : null
}

interface Lines {
  name: string | null
  segments: TrackPoint[][]
  count: number
}

const emptyLines = (): Lines => ({ name: null, segments: [], count: 0 })

export function parseGpx(text: string): Track {
  const tracks = emptyLines()
  const routes = emptyLines()
  /** Local names of the open elements. */
  const open: string[] = []
  let rootClosed = false
  let segment: TrackPoint[] | null = null
  let point: TrackPoint | null = null
  /** The raw text of the `name` or `ele` being read. */
  let captured: string | null = null

  const keep = (from: number, to: number) => {
    if (captured !== null && captured.length < MAX_TEXT) {
      captured += text.slice(from, Math.min(to, from + MAX_TEXT))
    }
  }

  // A CDATA section is literal: its `&` is escaped so that decoding gives it back.
  const keepLiteral = (from: number, to: number) => {
    if (captured !== null && captured.length < MAX_TEXT) {
      captured += text.slice(from, Math.min(to, from + MAX_TEXT)).replaceAll('&', '&amp;')
    }
  }

  const opened = (tag: Tag) => {
    const name = tag.name
    if (open.length === 0) {
      if (name !== 'gpx' || rootClosed) fail()
    } else if (open.length >= MAX_DEPTH) fail()
    const parent = open.at(-1)
    const grand = open.at(-2)
    open.push(name)
    if ((name === 'trkseg' && parent === 'trk') || (name === 'rte' && parent === 'gpx')) {
      segment = []
      ;(name === 'rte' ? routes : tracks).segments.push(segment)
    } else if (
      (name === 'trkpt' && parent === 'trkseg' && grand === 'trk') ||
      (name === 'rtept' && parent === 'rte')
    ) {
      point = pointFrom(tag)
      if (!point || !segment) return
      segment.push(point)
      const lines = name === 'rtept' ? routes : tracks
      if (++lines.count > MAX_GPX_POINTS) throw new GpxError('too-large')
    } else if (name === 'ele' && (parent === 'trkpt' || parent === 'rtept')) {
      captured = ''
    } else if (name === 'name' && (parent === 'trk' || parent === 'rte')) {
      captured = ''
    }
  }

  const closed = (name: string) => {
    if (open.pop() !== name) fail()
    if (open.length === 0) rootClosed = true
    if (captured !== null && (name === 'ele' || name === 'name')) {
      if (name === 'ele') {
        const ele = numberFrom(decode(captured))
        if (ele !== undefined && point) point.ele = ele
      } else {
        const lines = open.at(-1) === 'rte' ? routes : tracks
        lines.name ??= decode(captured).trim().slice(0, MAX_NAME) || null
      }
      captured = null
    }
    if (name === 'trkpt' || name === 'rtept') point = null
  }

  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0
  while (isSpace(text.charCodeAt(i))) i++
  if (text[i] !== '<') fail()

  while (i < text.length) {
    const lt = text.indexOf('<', i)
    if (lt === -1) break
    keep(i, lt)
    if (text.startsWith('<!--', lt)) i = after(text, '-->', lt + 4)
    else if (text.startsWith('<![CDATA[', lt)) {
      i = after(text, ']]>', lt + 9)
      keepLiteral(lt + 9, i - 3)
    } else if (text.startsWith('<?', lt)) i = after(text, '?>', lt + 2)
    else if (text.startsWith('<!', lt)) i = skipDoctype(text, lt + 2)
    else if (text.startsWith('</', lt)) {
      i = after(text, '>', lt + 2)
      closed(localName(text.slice(lt + 2, i - 1).trimEnd()))
    } else {
      const tag = startTag(text, lt + 1)
      i = tag.end
      opened(tag)
      if (tag.selfClosed) closed(tag.name)
    }
  }
  if (!rootClosed || open.length > 0) fail()

  const drawable = (lines: Lines) => lines.segments.filter((s) => s.length > 1)
  const fromTracks = drawable(tracks)
  const [used, segments] = fromTracks.length > 0 ? [tracks, fromTracks] : [routes, drawable(routes)]
  if (segments.length === 0) throw new GpxError('no-line')
  return { name: used.name, segments }
}
