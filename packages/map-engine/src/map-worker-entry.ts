/** The one file of every worker of the map: see `map-worker.ts`. */
import { serveClip } from './aerial/clip-worker'
import { serveContours } from './contours/contour-worker'
import { serveFilter } from './layers/filter-worker'
import type { MapWorkerName } from './map-worker'
import { servePaths } from './paths/worker'
import { serveResample } from './relief/resample-worker'
import { decodeImage, encodePng } from './slope/browser-image'
import { servePaint } from './slope/paint-worker'
import { serveStations } from './stations/worker'
import { serveSun } from './sun/worker'

/** This worker's end of the messages, as each job types it. */
const port = <Port>() => self as unknown as Port

const serve: Record<MapWorkerName, () => void> = {
  contours: () => serveContours(port()),
  filter: () => serveFilter(port()),
  paths: () => servePaths(port()),
  photo: () => serveClip(port()),
  relief: () => serveResample(port(), { decodeImage, encodePng }),
  slope: () => servePaint(port(), { decodeImage, encodePng }),
  // The winter map is painted by the slope's code in a worker of its own, with its own memory.
  winter: () => servePaint(port(), { decodeImage, encodePng }),
  stations: () => serveStations(port()),
  sun: () =>
    serveSun(port(), {
      decodeImage,
      toImage: (rgba, width, height) =>
        createImageBitmap(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height)),
    }),
}

serve[self.name as MapWorkerName]()
