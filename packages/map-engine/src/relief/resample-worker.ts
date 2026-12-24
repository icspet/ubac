/**
 * Upsampling a coarser elevation tile for a finer one, off the main thread (constitution V). This
 * file holds both ends: `serveResample` runs in the worker, `resampleClient` on the page.
 */
import type { DecodedImage } from '../slope/core'
import { type OverscaleWindow, overscaleTerrarium } from '../slope/overscale'
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from '../worker-jobs'

export type ResampleWindow = Pick<OverscaleWindow, 'scale' | 'x0' | 'y0'>

interface Resampling {
  type: 'resample'
  parent: ArrayBuffer
  window: ResampleWindow
}

export type ResampleRequest = (Resampling & { id: number }) | Cancel
export type ResampleReply = JobReply
export type ResamplePort<Out, In> = JobPort<Out, In>

export interface ResampleDeps {
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  encodePng: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ArrayBuffer>
}

export function serveResample(
  port: ResamplePort<ResampleReply, ResampleRequest>,
  deps: ResampleDeps,
): void {
  serveJobs<Resampling>(port, async ({ parent, window }, cancelled) => {
    const image = await deps.decodeImage(parent)
    if (cancelled()) return
    const rgba = overscaleTerrarium(image, window, 'extend')
    return deps.encodePng(rgba, image.width, image.height)
  })
}

export type Resample = (
  parent: ArrayBuffer,
  window: ResampleWindow,
  signal: AbortSignal,
) => Promise<ArrayBuffer>

/** Makes the worker on the first tile that needs it, and a new one after a worker error. */
export function resampleClient(
  createWorker: () => ResamplePort<ResampleRequest, ResampleReply>,
): Resample {
  const run = workerJobs<Resampling>(createWorker, {
    cannot: 'Cannot resample elevation',
    failed: 'The elevation worker failed',
  })
  return (parent, window, signal) => run({ type: 'resample', parent, window }, signal)
}
