import { fromUrl } from 'geotiff'

/**
 * ICGC "Model d'elevacions del terreny de Catalunya, LiDAR 5 m, 2021-2023": GeoTIFF in
 * EPSG:25831 (ETRS89 / UTM 31N), 5 m pixel, null -9999, served with HTTP range requests.
 */
export const ICGC_DTM_URL =
  'https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif'
export const ICGC_CELL_M = 5

const A = 6378137
const F = 1 / 298.257222101
const K0 = 0.9996
const FALSE_EASTING = 500000

/** Longitude and latitude (ETRS89, degrees) to UTM metres for a central meridian, Kruger series. */
export function toUtm(lat: number, lon: number, lon0: number): { e: number; n: number } {
  const n = F / (2 - F)
  const big = (A / (1 + n)) * (1 + (n * n) / 4 + n ** 4 / 64)
  const alpha = [
    n / 2 - (2 * n * n) / 3 + (5 * n ** 3) / 16,
    (13 * n * n) / 48 - (3 * n ** 3) / 5,
    (61 * n ** 3) / 240,
  ]
  const phi = (lat * Math.PI) / 180
  const lam = ((lon - lon0) * Math.PI) / 180
  const q = (2 * Math.sqrt(n)) / (1 + n)
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - q * Math.atanh(q * Math.sin(phi)))
  const xi = Math.atan2(t, Math.cos(lam))
  const eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t))
  let x = xi
  let y = eta
  alpha.forEach((c, i) => {
    const j = i + 1
    x += c * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta)
    y += c * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta)
  })
  return { e: FALSE_EASTING + K0 * big * y, n: K0 * big * x }
}

/** Horn slope in degrees at the centre of a 3x3 grid (row-major, metres) with `cell` spacing. */
export function hornSlope(g: ArrayLike<number>, cell: number): number {
  const v = (i: number) => g[i] ?? Number.NaN
  const dzdx = (v(2) + 2 * v(5) + v(8) - (v(0) + 2 * v(3) + v(6))) / (8 * cell)
  const dzdy = (v(6) + 2 * v(7) + v(8) - (v(0) + 2 * v(1) + v(2))) / (8 * cell)
  return (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI
}

export interface IcgcReading {
  /** Metres, the 5 m cell that contains the point. */
  elevation: number
  /** Horn slope over the 3x3 cells around it (15 m window). The reference value. */
  slope5m: number
  /** Horn slope over cells 3 apart (45 m window, 15 m spacing), close to Ubac's pixel size. */
  slope15m: number
}

/** ETRS89 / UTM 31N (EPSG:25831), the grid of the ICGC files. */
export const toUtm31 = (lat: number, lon: number) => toUtm(lat, lon, 3)

export async function openIcgc() {
  const tiff = await fromUrl(ICGC_DTM_URL)
  const image = await tiff.getImage()
  const [x0, y0] = image.getOrigin()
  return async function read(lat: number, lon: number): Promise<IcgcReading> {
    const { e, n } = toUtm31(lat, lon)
    const col = Math.floor((e - (x0 ?? 0)) / ICGC_CELL_M)
    const row = Math.floor(((y0 ?? 0) - n) / ICGC_CELL_M)
    const reach = 4
    const size = 2 * reach + 1
    const [band] = (await tiff.readRasters({
      window: [col - reach, row - reach, col + reach + 1, row + reach + 1],
      samples: [0],
    })) as unknown as [ArrayLike<number>]
    if (!band) throw new Error('ICGC returned no raster band')
    const at = (dx: number, dy: number) => band[(reach + dy) * size + reach + dx] ?? Number.NaN
    const grid = (step: number) =>
      [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => at(dx * step, dy * step)))
    const all = [...grid(1), ...grid(3)]
    if (all.some((value) => !Number.isFinite(value) || value <= -9000)) {
      throw new Error(`ICGC has no data at ${lat}, ${lon}`)
    }
    return {
      elevation: at(0, 0),
      slope5m: hornSlope(grid(1), ICGC_CELL_M),
      slope15m: hornSlope(grid(3), 3 * ICGC_CELL_M),
    }
  }
}

export async function icgcFileVersion(): Promise<string> {
  const res = await fetch(ICGC_DTM_URL, { method: 'HEAD' })
  return res.headers.get('last-modified') ?? 'unknown'
}

/** UTM 31N metres back to latitude and longitude, by Newton steps on `toUtm31`. */
export function fromUtm31(e: number, n: number, lat0: number, lon0: number): [number, number] {
  let lat = lat0
  let lon = lon0
  for (let i = 0; i < 20; i++) {
    const p = toUtm31(lat, lon)
    const q = toUtm31(lat + 1e-5, lon)
    const r = toUtm31(lat, lon + 1e-5)
    const a = (q.e - p.e) / 1e-5
    const b = (r.e - p.e) / 1e-5
    const c = (q.n - p.n) / 1e-5
    const d = (r.n - p.n) / 1e-5
    const det = a * d - b * c
    lat += (d * (e - p.e) - b * (n - p.n)) / det
    lon += (-c * (e - p.e) + a * (n - p.n)) / det
  }
  return [lat, lon]
}
