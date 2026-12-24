import { writeGpx } from '@ubac/map-engine/write-gpx'

/** Writes a GPX that needs no terrain. An error reaches the page as the worker's own. */
self.onmessage = ({ data }: MessageEvent<Parameters<typeof writeGpx>[0]>) => {
  self.postMessage(writeGpx(data))
}
