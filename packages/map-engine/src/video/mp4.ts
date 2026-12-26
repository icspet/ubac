/** The smallest MP4 file that holds one H.264 track: no sound, no names, no places. */

export interface EncodedFrame {
  data: Uint8Array<ArrayBuffer>
  /** Decoded on its own, so a player can jump to it. */
  key: boolean
}

export interface VideoTrack {
  width: number
  height: number
  /** Frames a second. */
  fps: number
  /** The encoder's `decoderConfig.description`: the content of the `avcC` box. */
  description: Uint8Array<ArrayBuffer>
  frames: readonly EncodedFrame[]
}

type Bytes = Uint8Array<ArrayBuffer>

const u32 = (...values: number[]): Bytes => {
  const out = new DataView(new ArrayBuffer(4 * values.length))
  values.forEach((value, i) => {
    out.setUint32(4 * i, value)
  })
  return new Uint8Array(out.buffer)
}

const u16 = (...values: number[]): Bytes => {
  const out = new DataView(new ArrayBuffer(2 * values.length))
  values.forEach((value, i) => {
    out.setUint16(2 * i, value)
  })
  return new Uint8Array(out.buffer)
}

const ascii = (text: string): Bytes => Uint8Array.from(text, (c) => c.charCodeAt(0))

function join(parts: readonly Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const box = (type: string, ...content: Bytes[]): Bytes => {
  const body = join(content)
  return join([u32(body.length + 8), ascii(type), body])
}

const ONE = 0x10000
/** No turn, no stretch. */
const MATRIX = [ONE, 0, 0, 0, ONE, 0, 0, 0, 0x40000000]
/** 72 dots per inch, which every file says and no player reads. */
const DPI = 0x480000
/** "und": no language. */
const NO_LANGUAGE = 0x55c4

function movie({ width, height, fps, description, frames }: VideoTrack, dataAt: number): Bytes {
  // One tick for each frame.
  const duration = frames.length
  const keys = frames.flatMap(({ key }, i) => (key ? [i + 1] : []))
  const sample = box(
    'avc1',
    u32(0),
    u16(0, 1),
    u32(0, 0, 0, 0),
    u16(width, height),
    u32(DPI, DPI, 0),
    u16(1),
    new Uint8Array(32),
    u16(24, 0xffff),
    box('avcC', description),
  )
  const table = box(
    'stbl',
    box('stsd', u32(0, 1), sample),
    box('stts', u32(0, 1, duration, 1)),
    box('stss', u32(0, keys.length, ...keys)),
    box('stsc', u32(0, 1, 1, duration, 1)),
    box('stsz', u32(0, 0, duration, ...frames.map(({ data }) => data.length))),
    box('stco', u32(0, 1, dataAt)),
  )
  const media = box(
    'mdia',
    box('mdhd', u32(0, 0, 0, fps, duration), u16(NO_LANGUAGE, 0)),
    box('hdlr', u32(0, 0), ascii('vide'), u32(0, 0, 0), ascii('v\0')),
    box(
      'minf',
      box('vmhd', u32(1), u16(0, 0, 0, 0)),
      box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
      table,
    ),
  )
  return box(
    'moov',
    box(
      'mvhd',
      u32(0, 0, 0, fps, duration, ONE),
      u16(0x100, 0),
      u32(0, 0),
      u32(...MATRIX),
      u32(0, 0, 0, 0, 0, 0, 2),
    ),
    box(
      'trak',
      box(
        'tkhd',
        u32(3, 0, 0, 1, 0, duration, 0, 0),
        u16(0, 0, 0, 0),
        u32(...MATRIX),
        u32(width * ONE, height * ONE),
      ),
      media,
    ),
  )
}

/**
 * The file as parts for a `Blob`, so that the frames are not copied. The index goes before the
 * frames: a chat can show the start before it has the whole file.
 */
export function mp4Parts(track: VideoTrack): Bytes[] {
  const { frames } = track
  if (!frames[0]?.key) throw new Error('A video must start with a key frame')
  const type = box('ftyp', ascii('isom'), u32(512), ascii('isomavc1mp41'))
  // The index is as long wherever it says that the frames start.
  const dataAt = type.length + movie(track, 0).length + 8
  const size = frames.reduce((sum, { data }) => sum + data.length, 0)
  return [
    type,
    movie(track, dataAt),
    u32(size + 8),
    ascii('mdat'),
    ...frames.map(({ data }) => data),
  ]
}
