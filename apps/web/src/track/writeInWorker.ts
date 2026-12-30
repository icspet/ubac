import type { LineToLink, LinkResult } from '@ubac/map-engine/link'
import type { writeGpx } from '@ubac/map-engine/write-gpx'
// Inline: its code comes with the panel's, so an export asks the network for nothing.
import GpxWorker from './gpx.worker.ts?worker&inline'

const NAMED = { name: 'line export' }

/** The text of a GPX that needs no terrain, written off the main thread. Null when it fails. */
export function writeInWorker(gpx: Parameters<typeof writeGpx>[0]): Promise<string | null> {
  return new Promise((resolve) => {
    const worker = new GpxWorker(NAMED)
    const done = (text: string | null) => {
      worker.terminate()
      resolve(text)
    }
    worker.onmessage = ({ data }: MessageEvent<string>) => done(data)
    worker.onerror = (event) => {
      // Not logged: the error may quote the line.
      event.preventDefault()
      done(null)
    }
    worker.postMessage(gpx)
  })
}

/**
 * Makes the links of a line off the main thread: a long one takes a while to simplify. `made` is
 * given null when it cannot be done.
 */
export function linkInWorker(
  line: LineToLink,
  base: string,
  made: (name: string, result: LinkResult | null) => void,
) {
  const worker = new GpxWorker(NAMED)
  worker.onmessage = ({ data }: MessageEvent<{ name: string; result: LinkResult }>) =>
    made(data.name, data.result)
  worker.onerror = (event) => {
    // Not logged: the error may quote the line.
    event.preventDefault()
    made('', null)
  }
  worker.postMessage({ line, base })
  return {
    ask: (name: string) => worker.postMessage({ name }),
    stop: () => worker.terminate(),
  }
}
