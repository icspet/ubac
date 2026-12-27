import { type LineToLink, prepareLink } from '@ubac/map-engine/link'
import { writeGpx } from '@ubac/map-engine/write-gpx'

export type GpxWorkerRequest =
  | Parameters<typeof writeGpx>[0]
  /** The line to make links of, then each name one is asked for. */
  | { line: LineToLink; base: string }
  | { name: string }

let make: ReturnType<typeof prepareLink> | undefined

/**
 * What a line is written as for someone else, off the main thread: a GPX that needs no terrain, or
 * its link. An error reaches the page as the worker's own.
 */
self.onmessage = ({ data }: MessageEvent<GpxWorkerRequest>) => {
  if ('line' in data) make = prepareLink(data.line, data.base)
  else if ('segments' in data) self.postMessage(writeGpx(data))
  else self.postMessage({ name: data.name, result: make?.(data.name) })
}
