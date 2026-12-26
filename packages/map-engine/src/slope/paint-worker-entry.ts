/** The slope worker: see `paint-worker.ts`. */
import { decodeImage, encodePng } from './browser-image'
import { type PaintPort, type PaintReply, type PaintRequest, servePaint } from './paint-worker'

servePaint(self as unknown as PaintPort<PaintReply, PaintRequest>, { decodeImage, encodePng })
