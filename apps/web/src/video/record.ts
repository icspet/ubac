import type { AerialServiceId } from '@ubac/map-engine'
import type { LineProfile } from '@ubac/map-engine/profile'
import type { Dashing, TrackLines } from '@ubac/map-engine/track'
import {
  cameraAt,
  type EncodedFrame,
  frameCount,
  lineGradient,
  mp4Parts,
  panelPainter,
  shareAt,
  type Timing,
  VIDEO,
  VIDEO_PIXEL_RATIO,
  type VideoPath,
  videoPath,
} from '@ubac/map-engine/video'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  creditOf,
  drawLine,
  lacking,
  missingNote,
  next,
  openMap,
  type Part,
  readView,
  TRAVELLED,
} from './off-map'

export interface VideoLine {
  name: string | null
  /** As the map draws it, trimmed. */
  drawn: TrackLines
  /** As the profile measures it, trimmed. */
  measured: TrackLines
  profile: LineProfile
  notes: readonly string[]
  /** Who made it, as far as it is known. */
  origin: 'file' | 'drawn' | 'shared'
  /** Some terrain data could not be loaded. */
  failed: boolean
  /** The dashed parts of a drawn line. */
  dashes?: Dashing | undefined
}

const { width, height } = VIDEO
/** The best first: some phones encode only the simpler ones. */
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']
/** About 20 MB for the whole video. */
const BITRATE = 8e6
const KEY_FRAME_SECONDS = 2
/** Frames waiting for the encoder: more would only take memory. */
const QUEUE = 4

const hook = import.meta.env.VITE_TEST_HOOKS ? window.__ubacVideo : undefined
const timing: Timing = hook ?? VIDEO
/** Places of the line whose terrain and photo are read before the first frame. */
const STOPS = hook?.stops ?? 12
/** What is not there by then is said to be missing. */
const STOP_LIMIT_MS = hook?.limitMs ?? 8000
/** For tiles that a frame still lacks, in the whole video. */
const LATE_LIMIT_MS = hook?.limitMs ?? 15_000

async function encoderConfig(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      framerate: timing.fps,
      bitrate: BITRATE,
      avc: { format: 'avc' },
    }
    const answer = await VideoEncoder.isConfigSupported(config).catch(() => null)
    if (answer?.supported) return config
  }
  return null
}

export const canMakeVideos = async () => (await encoderConfig()) !== null

/** Milliseconds that the page has been seen: a hidden one does not draw. Counts until `signal` aborts. */
function seenClock(signal: AbortSignal) {
  let seen = 0
  let from = document.hidden ? null : performance.now()
  const now = () => seen + (from === null ? 0 : performance.now() - from)
  document.addEventListener(
    'visibilitychange',
    () => {
      seen = now()
      from = document.hidden ? null : performance.now()
    },
    { signal },
  )
  return now
}

/** Reads the ground of the whole line, and says which services' photo it has and what is missing. */
async function visit(map: MapLibreMap, path: VideoPath, signal: AbortSignal, onStop: () => void) {
  const inView = new Set<AerialServiceId>()
  const missing = new Set<Part>()
  for (let i = 0; i <= STOPS; i++) {
    map.jumpTo(cameraAt(path, i / STOPS))
    const view = await readView(map, signal, STOP_LIMIT_MS)
    for (const id of view.here) inView.add(id)
    for (const part of view.missing) missing.add(part)
    onStop()
  }
  return { inView, missing }
}

export type Progress = { stage: 'loading' | 'making'; share: number }

interface Options {
  /** Where each frame is drawn, and seen while the video is made. */
  canvas: HTMLCanvasElement
  /** An element of the page, out of sight, for the map to live in. */
  stage: HTMLElement
  signal: AbortSignal
  onProgress: (progress: Progress) => void
}

/** Makes the MP4 on this device. Rejects when it cannot, or when `signal` aborts. */
export async function recordVideo(line: VideoLine, options: Options): Promise<Blob> {
  const { canvas, stage, onProgress } = options
  const config = await encoderConfig()
  const path = videoPath(line.drawn, line.measured)
  const g = canvas.getContext('2d', { alpha: false })
  if (!config || !path || !g) throw new Error('Cannot make a video')
  const broken = new AbortController()
  const ended = new AbortController()
  const clock = seenClock(ended.signal)
  const signal = AbortSignal.any([options.signal, broken.signal])

  const frames: EncodedFrame[] = []
  let newest = -1
  let description: Uint8Array<ArrayBuffer> | undefined
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const given = meta?.decoderConfig?.description
      if (given) {
        const view = ArrayBuffer.isView(given)
          ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength)
          : new Uint8Array(given)
        description = new Uint8Array(view)
      }
      // The file has no place for frames out of order.
      if (chunk.timestamp <= newest) broken.abort(new Error('The encoder changed the order'))
      newest = chunk.timestamp
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      frames.push({ data, key: chunk.type === 'key' })
    },
    error: (error) => broken.abort(error),
  })
  let map: MapLibreMap | undefined
  let close: (() => void) | undefined
  try {
    encoder.configure(config)
    ;({ map, close } = await openMap(stage, cameraAt(path, 0), VIDEO_PIXEL_RATIO, signal))
    map.on('webglcontextlost', () => broken.abort(new Error('The map was lost')))
    drawLine(map, path, line.profile, { casing: 11, whole: 6, travelled: 7 })

    let stops = 0
    onProgress({ stage: 'loading', share: 0 })
    const { inView, missing } = await visit(map, path, signal, () => {
      stops++
      onProgress({ stage: 'loading', share: stops / (STOPS + 1) })
    })
    const font = getComputedStyle(document.documentElement).getPropertyValue('--ubac-font-sans')
    await Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 40px ${font}`)))
    const paint = panelPainter(
      g,
      line.profile,
      {
        font,
        name: line.name,
        notes: line.notes,
        credit: creditOf(inView),
      },
      timing,
    )

    const count = frameCount(timing)
    const every = Math.round(KEY_FRAME_SECONDS * timing.fps)
    const { columns } = line.profile
    let late = LATE_LIMIT_MS
    let last = -1
    for (let frame = 0; frame < count; frame++) {
      const share = shareAt(frame, timing)
      if (share !== last) {
        last = share
        map.jumpTo(cameraAt(path, share))
        const until = path.progress(share * path.length, 'before')
        map.setPaintProperty(TRAVELLED, 'line-gradient', lineGradient(path, columns, { until }))
      }
      await next(map, 'render', signal)
      if (late > 0 && !map.areTilesLoaded()) {
        const from = clock()
        const whole = await next(map, 'idle', signal, late)
        if (!whole) for (const part of lacking(map, inView, true)) missing.add(part)
        late -= clock() - from
        await next(map, 'render', signal)
      }
      // In the same task as the render: after it the browser may clear the map's canvas.
      g.drawImage(map.getCanvas(), 0, 0, width, height)
      for (const part of lacking(map, inView, true)) missing.add(part)
      paint(frame, missingNote(missing))
      const picture = new VideoFrame(canvas, { timestamp: (frame * 1e6) / timing.fps })
      encoder.encode(picture, { keyFrame: frame % every === 0 })
      picture.close()
      while (encoder.encodeQueueSize > QUEUE) {
        signal.throwIfAborted()
        await new Promise((resolve) => setTimeout(resolve, 2))
      }
      onProgress({ stage: 'making', share: (frame + 1) / count })
    }
    await encoder.flush()
    signal.throwIfAborted()
    if (frames.length !== count) throw new Error('The encoder lost frames')
    if (!description) throw new Error('The encoder gave no description')
    const { fps } = timing
    return new Blob(mp4Parts({ width, height, fps, description, frames }), { type: 'video/mp4' })
  } finally {
    ended.abort()
    if (encoder.state !== 'closed') encoder.close()
    close?.()
  }
}
