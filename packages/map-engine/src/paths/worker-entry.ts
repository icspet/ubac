/** The paths worker: see `worker.ts`. */
import type { JobPort } from '../worker-jobs'
import { type PathsReply, type PathsRequest, servePaths } from './worker'

servePaths(self as unknown as JobPort<PathsReply, PathsRequest>)
