import { AERIAL_SERVICES, type AerialServiceId, servicesIn } from '@ubac/map-engine'
import { LOGO, POSTER, POSTER_WIDTHS, posterPanel } from '@ubac/map-engine/poster'
import { cameraForTrack, linesOfColumns } from '@ubac/map-engine/track'
import { uphillBearing } from '@ubac/map-engine/uphill'
import { VIDEO_PIXEL_RATIO, type VideoPath, videoPath } from '@ubac/map-engine/video'
import logoUrl from '../ui/ubac-horizontal-dark.svg'
import {
  creditOf,
  drawLine,
  footprintOf,
  missingNote,
  next,
  openMap,
  type Part,
  readView,
} from '../video/off-map'
import type { VideoLine } from '../video/record'

/** What is not there by then is said to be missing. A poster waits longer than a video frame. */
const LIMIT_MS = (import.meta.env.VITE_TEST_HOOKS && window.__ubacVideo?.limitMs) || 30_000
/** Widths of the line and of its dark edge, in screen points of the map. */
const LINE = { casing: 14, whole: 8 }
/** Room left round the line, as a share of the width of the poster: more over its top, for names. */
const AIR = { side: 0.08, top: 0.14 }
/** Less tilted than the map frames a line: a crest near the top hides less of what is under it. */
const PITCH = 40

export interface Poster {
  blob: Blob
  /** What of the scene is not in the picture; empty for none. */
  missing: string
  /** All the words written on it. */
  words: string
}

interface Options {
  /** An element of the page, out of sight, for the map to live in. */
  stage: HTMLElement
  signal: AbortSignal
}

/** The notices about the ground in view that did not come, or has no photo at all. */
function notices(missing: ReadonlySet<Part>, outline: [number, number][]) {
  const bare = outline.filter((point) => servicesIn([point, point, point]).length === 0)
  return [
    missingNote(missing),
    bare.length === outline.length
      ? 'No aerial photo here.'
      : bare.length > 0
        ? 'No aerial photo for part of this view.'
        : '',
  ].filter(Boolean)
}

/** One try at a size. Rejects when this device cannot draw it. */
async function draw(
  line: VideoLine,
  path: VideoPath,
  title: { name: string; date: string },
  width: number,
  { stage, signal: asked }: Options,
): Promise<Poster> {
  const size = { width, height: (width * POSTER.height) / POSTER.width }
  const scale = (width * VIDEO_PIXEL_RATIO) / POSTER.width
  const canvas = document.createElement('canvas')
  canvas.width = size.width * VIDEO_PIXEL_RATIO
  canvas.height = size.height * VIDEO_PIXEL_RATIO
  const g = canvas.getContext('2d', { alpha: false })
  if (!g) throw new Error('Cannot draw a canvas of the poster')
  g.scale(scale, scale)

  const root = getComputedStyle(document.documentElement)
  const font = root.getPropertyValue('--ubac-font-sans')
  const mono = root.getPropertyValue('--ubac-font-mono')
  await Promise.all(
    [`400 40px ${font}`, `700 40px ${font}`, `500 40px ${mono}`].map((face) =>
      document.fonts.load(face),
    ),
  )
  const logo = new Image(LOGO.width, LOGO.height)
  logo.src = logoUrl
  await logo.decode()

  const written = { ...title, notes: line.notes, font, mono }
  // The line is framed above the panel at its tallest: with every credit and notice.
  const tallest = posterPanel(
    g,
    line.profile,
    { ...written, credit: creditOf(new Set(AERIAL_SERVICES.map((s) => s.id))) },
    ['Part of the photo and relief did not load.', 'No aerial photo for part of this view.'],
  ).height
  const measured = linesOfColumns(line.profile.columns)
  const uphill = uphillBearing(
    measured.map((segment) =>
      segment.map(([lng, lat, ele]) => (ele === undefined ? { lng, lat } : { lng, lat, ele })),
    ),
  )
  const side = size.width * AIR.side
  const { duration: _, ...camera } = cameraForTrack(
    measured,
    size,
    {
      top: size.width * AIR.top,
      right: side,
      left: side,
      bottom: (tallest * scale) / VIDEO_PIXEL_RATIO,
    },
    { bearing: 0, uphill, pitch: PITCH },
    true,
  )

  const lost = new AbortController()
  const signal = AbortSignal.any([asked, lost.signal])
  stage.style.width = `${size.width}px`
  stage.style.height = `${size.height}px`
  const { map, close } = await openMap(stage, camera, VIDEO_PIXEL_RATIO, signal)
  try {
    map.on('webglcontextlost', () => lost.abort(new Error('The map was lost')))
    const drawing = map.getCanvas()
    const gl = drawing.getContext('webgl2')
    // A graphics chip that cannot hold this size gives a smaller one, which would be stretched.
    if (drawing.width !== canvas.width || gl?.drawingBufferWidth !== canvas.width) {
      throw new Error(`The device cannot draw a map ${canvas.width} px wide`)
    }
    drawLine(map, path, line.profile, LINE)

    const inView = new Set<AerialServiceId>()
    const missing = new Set<Part>()
    // Twice: the ground that loads moves the camera's height, and with it the tiles in view.
    for (let round = 0; round < 2; round++) {
      map.jumpTo(camera)
      const view = await readView(map, signal, LIMIT_MS)
      for (const id of view.here) inView.add(id)
      missing.clear()
      for (const part of view.missing) missing.add(part)
    }
    const lacks = notices(missing, footprintOf(map))
    await next(map, 'render', signal)
    // In the same task as the render: after it the browser may clear the map's canvas.
    g.drawImage(drawing, 0, 0, POSTER.width, POSTER.height)
    const panel = posterPanel(
      g,
      line.profile,
      { ...written, credit: creditOf(inView) },
      lacks,
      logo,
    )
    panel.draw()
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    signal.throwIfAborted()
    if (!blob) throw new Error(`Cannot write a PNG ${canvas.width} px wide`)
    return { blob, missing: lacks.join(' '), words: panel.words.join(' ') }
  } finally {
    close()
    canvas.width = 0
  }
}

/**
 * Makes the PNG on this device, as large as it can draw. Rejects when it cannot, or when `signal`
 * aborts.
 */
export async function makePoster(
  line: VideoLine,
  title: { name: string; date: string },
  options: Options,
): Promise<Poster> {
  const path = videoPath(line.drawn, line.measured)
  if (!path) throw new Error('The line is too short for a poster')
  let failure: unknown
  for (const width of POSTER_WIDTHS) {
    try {
      return await draw(line, path, title, width, options)
    } catch (error) {
      options.signal.throwIfAborted()
      failure = error
    }
  }
  throw failure
}
