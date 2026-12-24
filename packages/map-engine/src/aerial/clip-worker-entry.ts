/** The photo worker: see `clip-worker.ts`. */
import type { JobPort } from '../worker-jobs'
import { type ClipReply, type ClipRequest, serveClip } from './clip-worker'

serveClip(self as unknown as JobPort<ClipReply, ClipRequest>)
