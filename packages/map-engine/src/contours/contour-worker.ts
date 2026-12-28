/** The contour worker: elevation images in, a vector tile out. See `layers/contour-layer.ts`. */
import type { TraceJob } from '../layers/contour-layer'
import { decodeImage } from '../slope/browser-image'
import { decodeTerrarium } from '../slope/terrarium'
import { serveJobs } from '../worker-jobs'
import { contourTile, DEM_SIZE, ownDemTile } from './tile'

// Nothing decoded is kept: a tile that had only coarse data can be read again with fine data.
export const serveContours = (port: Parameters<typeof serveJobs<TraceJob>>[0]) =>
  serveJobs<TraceJob>(port, async ({ tile, dems, coarse }, cancelled) => {
    const images = new Map(
      await Promise.all(
        dems.map(async ({ x, y, data }) => [`${x}/${y}`, (await decodeImage(data)).data] as const),
      ),
    )
    // Gives way, so that a cancel already sent is read before the tracing.
    await new Promise((resolve) => setTimeout(resolve))
    if (cancelled()) return
    const across = 2 ** ownDemTile(tile).z
    return contourTile(
      tile,
      (px, py) => {
        const x = (Math.floor(px / DEM_SIZE) + across) % across
        const rgba = images.get(`${x}/${Math.floor(py / DEM_SIZE)}`)
        if (!rgba) return Number.NaN
        const i = ((px % DEM_SIZE) + DEM_SIZE) % DEM_SIZE
        const j = ((py % DEM_SIZE) + DEM_SIZE) % DEM_SIZE
        const at = (j * DEM_SIZE + i) * 4
        return decodeTerrarium(rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0)
      },
      coarse,
    ).buffer as ArrayBuffer
  })
