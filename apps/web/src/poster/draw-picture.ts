import type { CameraOptions, Map as MapLibreMap } from 'maplibre-gl'
import { openMap } from '../video/off-map'

/** What a poster and a card share: how a picture is drawn on this device, and written. */

/** What is not there by then is said to be missing. A picture waits longer than a video frame. */
export const PICTURE_LIMIT_MS =
  (import.meta.env.VITE_TEST_HOOKS && window.__ubacVideo?.limitMs) || 30_000

export interface DrawOptions {
  /** An element of the page, out of sight, for the map to live in. */
  stage: HTMLElement
  signal: AbortSignal
}

/** The families a canvas writes with, once they are loaded. */
export async function pictureFonts() {
  const root = getComputedStyle(document.documentElement)
  const font = root.getPropertyValue('--ubac-font-sans')
  const mono = root.getPropertyValue('--ubac-font-mono')
  await Promise.all(
    [`400 40px ${font}`, `700 40px ${font}`, `500 40px ${mono}`].map((face) =>
      document.fonts.load(face),
    ),
  )
  return { font, mono }
}

/** Runs `draw` with a map of `size`, closed however it ends. Its signal aborts if the map is lost. */
export async function withMap<T>(
  { stage, signal: asked }: DrawOptions,
  size: { width: number; height: number },
  camera: CameraOptions,
  pixelRatio: number,
  view: 'aerial' | 'relief',
  draw: (map: MapLibreMap, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const lost = new AbortController()
  const signal = AbortSignal.any([asked, lost.signal])
  stage.style.width = `${size.width}px`
  stage.style.height = `${size.height}px`
  const { map, close } = await openMap(stage, camera, pixelRatio, signal, view)
  try {
    map.on('webglcontextlost', () => lost.abort(new Error('The map was lost')))
    return await draw(map, signal)
  } finally {
    close()
  }
}

export async function writePng(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  signal.throwIfAborted()
  if (!blob) throw new Error(`Cannot write a PNG ${canvas.width} px wide`)
  return blob
}
