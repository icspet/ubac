/**
 * Drawing a tile from its images and cutting it to its country, off the main thread (constitution
 * V). This file holds both ends: `serveClip` runs in the worker, `clipClient` on the page.
 */
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from '../worker-jobs'
import { AERIAL_IMAGE_SIZE, type PlacedImage } from './image'
import type { DrawPhoto } from './load'

/** How far past the border a cut tile keeps its photo, so that two services leave no seam. */
const OVERLAP_PX = 1.5

interface Clipping {
  images: PlacedImage[]
  rings: number[][]
}

export type ClipRequest = (Clipping & { id: number }) | Cancel
export type ClipReply = JobReply<ImageBitmap>

/** Exported to measure its cost. */
export async function clip({ images, rings }: Clipping): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(AERIAL_IMAGE_SIZE, AERIAL_IMAGE_SIZE)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is not available')
  // One at a time, so that a broken image leaves no other bitmap open.
  for (const { image, x, y, size } of images) {
    const bitmap = await createImageBitmap(new Blob([image]))
    context.drawImage(bitmap, x, y, size, size)
    bitmap.close()
  }
  if (rings.length > 0) {
    // The shape and its overlap on their own canvas, so that they keep the photo in one step.
    const mask = new OffscreenCanvas(canvas.width, canvas.height)
    const shape = mask.getContext('2d')
    if (!shape) throw new Error('2D canvas is not available')
    shape.beginPath()
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i += 2) {
        shape[i === 0 ? 'moveTo' : 'lineTo'](ring[i] as number, ring[i + 1] as number)
      }
      shape.closePath()
    }
    shape.fill('evenodd')
    shape.lineWidth = 2 * OVERLAP_PX
    shape.stroke()
    context.globalCompositeOperation = 'destination-in'
    context.drawImage(mask, 0, 0)
  }
  return canvas.transferToImageBitmap()
}

export function serveClip(port: JobPort<ClipReply, ClipRequest>): void {
  serveJobs<Clipping, ImageBitmap>(port, clip)
}

/** Makes the worker on the first tile to draw, and a new one after a worker error. */
export function clipClient(createWorker: () => JobPort<ClipRequest, ClipReply>): {
  draw: DrawPhoto
  stop: () => void
} {
  const run = workerJobs<Clipping, ImageBitmap>(createWorker, {
    cannot: 'Cannot draw the photo',
    failed: 'The photo worker failed',
  })
  return {
    draw: (images, rings, signal) =>
      run(
        { images, rings },
        signal,
        images.map(({ image }) => image),
      ),
    stop: () => run.stop('The aerial view was left'),
  }
}
