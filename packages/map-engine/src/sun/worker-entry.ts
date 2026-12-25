/** The sun worker: see `worker.ts`. */
import { decodeImage } from '../slope/browser-image'
import type { JobPort } from '../worker-jobs'
import { type SunReply, type SunRequest, serveSun } from './worker'

serveSun(self as unknown as JobPort<SunReply, SunRequest>, {
  decodeImage,
  toImage: (rgba, width, height) =>
    createImageBitmap(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height)),
})
