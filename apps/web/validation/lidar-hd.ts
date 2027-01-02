import type { SampleUtm } from './icgc'
import { bilinear, FRANCE_LIDAR_LAYER, type Grid, lambert93, wmsGrid } from './zc-refs'

/** The IGN LiDAR HD terrain model (0.5 m), open licence 2.0, as the WMS serves it. */
export const LIDAR_HD_URL = 'https://geoservices.ign.fr/lidarhd'
/** What is asked for, in metres: the finest at which a whole massif fits in one answer. */
const ASKED_M = 2.5
/** Cells averaged by side, for the 5 m of the ICGC: finer ground than our pixel is not compared. */
const MEAN = 2

/** Averages square blocks of cells. A block with a cell of no data has none. */
export function coarser({ data, w, h, res, x0, y0 }: Grid, by: number): Grid {
  const [wide, high] = [Math.floor(w / by), Math.floor(h / by)]
  const mean = new Float32Array(wide * high)
  for (let j = 0; j < high; j++) {
    for (let i = 0; i < wide; i++) {
      let sum = 0
      for (let dy = 0; dy < by; dy++) {
        for (let dx = 0; dx < by; dx++) {
          const value = data[(j * by + dy) * w + i * by + dx] ?? Number.NaN
          sum += value > -500 ? value : Number.NaN
        }
      }
      mean[j * wide + i] = sum / by ** 2
    }
  }
  return { x0, y0, res: res * by, w: wide, h: high, data: mean }
}

/** The model within `reach` metres of a point, read in Lambert-93 metres. No data reads as NaN. */
export async function lidarWindow(lat: number, lon: number, reach: number): Promise<SampleUtm> {
  const cell = ASKED_M * MEAN
  const half = Math.ceil(reach / cell) * cell
  const { e, n } = lambert93(lat, lon)
  const [x0, south] = [e - half, n - half].map((v) => Math.floor(v / cell) * cell) as [
    number,
    number,
  ]
  const data = await wmsGrid(FRANCE_LIDAR_LAYER, x0, south, 2 * half, ASKED_M)
  const side = (2 * half) / ASKED_M
  const grid = coarser({ x0, y0: south + 2 * half, res: ASKED_M, w: side, h: side, data }, MEAN)
  return (east, north) => bilinear(grid, east, north)
}
