/** The paths worker: tiles and two points in, the line between them out. See `finder.ts`. */
import type { TrackPosition } from '../track/track-layer'
import { type Cancel, type JobPort, type JobReply, serveJobs } from '../worker-jobs'
import { type Followed, followPaths } from './follow'
import type { PathTile } from './roads'
import type { Reach } from './route'

export interface PathsJob {
  tiles: PathTile[]
  from: TrackPosition
  to: TrackPosition
  reach?: Reach | undefined
}

export type PathsRequest = (PathsJob & { id: number }) | Cancel
export type PathsReply = JobReply<Followed>

export function servePaths(port: JobPort<PathsReply, PathsRequest>): void {
  serveJobs<PathsJob, Followed>(
    port,
    async ({ tiles, from, to, reach }, cancelled) => {
      // Gives way, so that a cancel already sent is read before the search.
      await new Promise((resolve) => setTimeout(resolve))
      return cancelled() ? undefined : followPaths(tiles, from, to, reach)
    },
    () => [],
  )
}
