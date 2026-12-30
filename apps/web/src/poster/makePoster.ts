import { AERIAL_SERVICES, type AerialServiceId } from '@ubac/map-engine'
import { LOGO, POSTER, POSTER_WIDTHS, photoNotice, posterPanel } from '@ubac/map-engine/poster'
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
  type Part,
  readView,
} from '../video/off-map'
import type { VideoLine } from '../video/record'
import { type DrawOptions, PICTURE_LIMIT_MS, pictureFonts, withMap, writePng } from './draw-picture'
import { keepPeakNames } from './names'
import type { Picture } from './PictureMaker'

/** Widths of the line and of its dark edge, in screen points of the map. */
const LINE = { casing: 14, whole: 8 }
/** Room left round the line, as a share of the width of the poster: more over its top, for names. */
const AIR = { side: 0.08, top: 0.14 }
/** Less tilted than the map frames a line: a crest near the top hides less of what is under it. */
const PITCH = 40

/** One try at a size. Rejects when this device cannot draw it. */
async function draw(
  line: VideoLine,
  path: VideoPath,
  title: { name: string; date: string },
  width: number,
  options: DrawOptions,
): Promise<Picture> {
  const size = { width, height: (width * POSTER.height) / POSTER.width }
  const scale = (width * VIDEO_PIXEL_RATIO) / POSTER.width
  const canvas = document.createElement('canvas')
  canvas.width = size.width * VIDEO_PIXEL_RATIO
  canvas.height = size.height * VIDEO_PIXEL_RATIO
  // Given back however the try ends: a smaller size comes next where memory is short.
  try {
    const g = canvas.getContext('2d', { alpha: false })
    if (!g) throw new Error('Cannot draw a canvas of the poster')
    g.scale(scale, scale)

    const { font, mono } = await pictureFonts()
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

    return await withMap(
      options,
      size,
      camera,
      VIDEO_PIXEL_RATIO,
      'aerial',
      async (map, signal) => {
        const drawing = map.getCanvas()
        const gl = drawing.getContext('webgl2')
        // A graphics chip that cannot hold this size gives a smaller one, which would be stretched.
        if (drawing.width !== canvas.width || gl?.drawingBufferWidth !== canvas.width) {
          throw new Error(`The device cannot draw a map ${canvas.width} px wide`)
        }
        drawLine(map, path, line.profile, LINE)
        keepPeakNames(map, line.drawn, line.profile.summary.highest)

        const inView = new Set<AerialServiceId>()
        const missing = new Set<Part>()
        // Twice: the ground that loads moves the camera's height, and with it the tiles in view.
        for (let round = 0; round < 2; round++) {
          map.jumpTo(camera)
          const view = await readView(map, signal, PICTURE_LIMIT_MS)
          for (const id of view.here) inView.add(id)
          missing.clear()
          for (const part of view.missing) missing.add(part)
        }
        const lacks = [missingNote(missing), photoNotice(map.getZoom(), footprintOf(map))].filter(
          Boolean,
        )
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
        // A canvas the device could not hold comes out black, with no error.
        const [x, y] = panel.sample
        const [r = 0, green = 0, b = 0] = g.getImageData(x * scale, y * scale, 1, 1).data
        if (r + green + b < 60) throw new Error(`The device drew a blank ${canvas.width} px canvas`)
        const blob = await writePng(canvas, signal)
        return { blob, missing: lacks.join(' '), words: panel.words.join(' ') }
      },
    )
  } finally {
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
  options: DrawOptions,
): Promise<Picture> {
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
