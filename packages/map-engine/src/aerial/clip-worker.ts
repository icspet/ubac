/**
 * Cutting a border tile to its country, off the main thread (constitution V). This file holds both
 * ends: `serveClip` runs in the worker, `clipClient` on the page.
 */
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from '../worker-jobs'
import type { CutPhoto } from './load'

/** How far past the border a cut tile keeps its photo, so that two services leave no seam. */
const OVERLAP_PX = 1.5

interface Clipping {
  image: ArrayBuffer
  rings: number[][]
}

export type ClipRequest = (Clipping & { id: number }) | Cancel
export type ClipReply = JobReply<ImageBitmap>

async function clip({ image, rings }: Clipping): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(new Blob([image]))
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is not available')
  // The shape first, then the photo where the shape is.
  context.beginPath()
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 2) {
      context[i === 0 ? 'moveTo' : 'lineTo'](ring[i] as number, ring[i + 1] as number)
    }
    context.closePath()
  }
  context.fill('evenodd')
  context.lineWidth = 2 * OVERLAP_PX
  context.stroke()
  context.globalCompositeOperation = 'source-in'
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas.transferToImageBitmap()
}

export function serveClip(port: JobPort<ClipReply, ClipRequest>): void {
  serveJobs<Clipping, ImageBitmap>(port, async (job) => {
    const start = performance.now()
    const cut = await clip(job)
    // Read by the measurements of the cost of a border tile (spec 013).
    performance.measure('ubac:aerial-clip', { start })
    return cut
  })
}

/** Makes the worker on the first border tile, and a new one after a worker error. */
export function clipClient(createWorker: () => JobPort<ClipRequest, ClipReply>): {
  cut: CutPhoto
  stop: () => void
} {
  const run = workerJobs<Clipping, ImageBitmap>(createWorker, {
    cannot: 'Cannot cut the photo',
    failed: 'The photo worker failed',
  })
  return {
    cut: (image, rings, signal) => run({ image, rings }, signal, [image]),
    stop: () => run.stop('The aerial view was left'),
  }
}
