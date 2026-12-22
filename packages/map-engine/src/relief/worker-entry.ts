/** The elevation worker: see `resample-worker.ts`. */
import { decodeImage, encodePng } from '../slope/browser-image'
import {
  type ResamplePort,
  type ResampleReply,
  type ResampleRequest,
  serveResample,
} from './resample-worker'

serveResample(self as unknown as ResamplePort<ResampleReply, ResampleRequest>, {
  decodeImage,
  encodePng,
})
