import { fromArrayBuffer, fromUrl } from 'geotiff'
import { hornSlope, ICGC_CELL_M, ICGC_DTM_URL, toUtm, toUtm31 } from './icgc'

/** What a reference gives for a point: the height of the cell and Horn slope on 5 m spacing. */
export interface RefReading {
  elevation: number
  slope5m: number
}

export type RefReader = (lat: number, lon: number) => Promise<RefReading>

const M_PER_DEG = 111_320

/** Offsets of a 3x3 grid, row-major from the north-west, in metres east and north. */
const offsets = (step: number) =>
  [1, 0, -1].flatMap((dn) => [-1, 0, 1].map((de) => [de * step, dn * step] as const))

async function getJson<T>(url: string, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      return (await res.json()) as T
    } catch (error) {
      if (i >= tries - 1) throw error
      await new Promise((r) => setTimeout(r, 500 * (i + 1)))
    }
  }
}

/**
 * IGN France geoplateforme altimetry service, resource `ign_rge_alti_wld`: the best RGE ALTI /
 * LiDAR HD height available at each point. Open licence 2.0, no account.
 */
export const readFrance: RefReader = async (lat, lon) => {
  // The service answers with the nearest cell, so a 3x3 grid at 5 m spacing can land twice on
  // one cell. Sample a 15 m square at 1 m spacing and take the slope of the best-fit plane.
  const half = 7
  const pts: { x: number; y: number }[] = []
  for (let y = half; y >= -half; y--) for (let x = -half; x <= half; x++) pts.push({ x, y })
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const lons = pts.map((p) => (lon + p.x / (M_PER_DEG * cosLat)).toFixed(7)).join('|')
  const lats = pts.map((p) => (lat + p.y / M_PER_DEG).toFixed(7)).join('|')
  const url =
    `https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${lons}&lat=${lats}` +
    '&resource=ign_rge_alti_wld&delimiter=|&zonly=true'
  const { elevations } = await getJson<{ elevations: number[] }>(url)
  if (elevations.length !== pts.length || elevations.some((z) => !(z > -500))) {
    throw new Error(`IGN has no height at ${lat}, ${lon}`)
  }
  let sxz = 0
  let syz = 0
  let sxx = 0
  pts.forEach((p, i) => {
    const z = elevations[i] ?? 0
    sxz += p.x * z
    syz += p.y * z
    sxx += p.x * p.x
  })
  const slope = (Math.atan(Math.hypot(sxz / sxx, syz / sxx)) * 180) / Math.PI
  return { elevation: elevations[(pts.length - 1) / 2] ?? Number.NaN, slope5m: slope }
}

/** swisstopo height service (swissALTI3D, 0.5 m source), sampled on a 5 m grid. Open data. */
export const readSwitzerland: RefReader = async (lat, lon) => {
  const lv = await getJson<{ easting: string; northing: string }>(
    `https://geodesy.geo.admin.ch/reframe/wgs84tolv95?easting=${lon}&northing=${lat}&format=json`,
  )
  const e0 = Number(lv.easting)
  const n0 = Number(lv.northing)
  const heights = await Promise.all(
    offsets(5).map(async ([de, dn]) => {
      const r = await getJson<{ height: string }>(
        `https://api3.geo.admin.ch/rest/services/height?easting=${e0 + de}&northing=${n0 + dn}&sr=2056`,
      )
      return Number(r.height)
    }),
  )
  if (heights.some((z) => !Number.isFinite(z)))
    throw new Error(`swisstopo: no height at ${lat}, ${lon}`)
  return { elevation: heights[4] ?? Number.NaN, slope5m: hornSlope(heights, 5) }
}

/**
 * IGN Spain MDT05 through the IDEE WCS 2.0.1 (`Elevacion25830_5`, ETRS89 / UTM 30N).
 * The window is 35 m wide; the middle 3x3 cells of what comes back are read.
 */
export const readSpain: RefReader = async (lat, lon) => {
  const { e, n } = toUtm(lat, lon, -3)
  const url =
    'https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage' +
    '&CoverageId=Elevacion25830_5' +
    `&subset=x(${Math.round(e - 17.5)},${Math.round(e + 17.5)})&subset=y(${Math.round(n - 17.5)},${Math.round(n + 17.5)})` +
    '&format=image/tiff'
  const res = await fetch(url)
  if (!res.ok) throw new Error(`IDEE WCS ${res.status}`)
  const tiff = await fromArrayBuffer(await res.arrayBuffer())
  const image = await tiff.getImage()
  const w = image.getWidth()
  const h = image.getHeight()
  const [band] = (await tiff.readRasters({ samples: [0] })) as unknown as [ArrayLike<number>]
  const cx = Math.floor(w / 2)
  const cy = Math.floor(h / 2)
  const g = [-1, 0, 1].flatMap((dy) =>
    [-1, 0, 1].map((dx) => band?.[(cy + dy) * w + cx + dx] ?? Number.NaN),
  )
  if (g.some((z) => !(z > -500))) throw new Error(`IDEE has no height at ${lat}, ${lon}`)
  return { elevation: g[4] ?? Number.NaN, slope5m: hornSlope(g, 5) }
}

/** A 5 m window of the ICGC DEM around a point, for resampling to other pixel sizes. */
export async function openIcgcWindow() {
  const tiff = await fromUrl(ICGC_DTM_URL)
  const image = await tiff.getImage()
  const [x0, y0] = image.getOrigin()
  return async function read(centreLat: number, centreLon: number, halfCells: number) {
    const { e, n } = toUtm31(centreLat, centreLon)
    const col = Math.floor((e - (x0 ?? 0)) / ICGC_CELL_M)
    const row = Math.floor(((y0 ?? 0) - n) / ICGC_CELL_M)
    const size = 2 * halfCells + 1
    const [band] = (await tiff.readRasters({
      window: [col - halfCells, row - halfCells, col + halfCells + 1, row + halfCells + 1],
      samples: [0],
    })) as unknown as [Float32Array]
    // UTM easting and northing of the centre of cell (0, 0) of the window.
    const originE = (x0 ?? 0) + (col - halfCells + 0.5) * ICGC_CELL_M
    const originN = (y0 ?? 0) - (row - halfCells + 0.5) * ICGC_CELL_M
    const height = (i: number, j: number) => band?.[j * size + i] ?? Number.NaN
    /** Bilinear height at a UTM 31N position. */
    const sample = (se: number, sn: number) => {
      const fx = (se - originE) / ICGC_CELL_M
      const fy = (originN - sn) / ICGC_CELL_M
      const i = Math.floor(fx)
      const j = Math.floor(fy)
      const tx = fx - i
      const ty = fy - j
      return (
        height(i, j) * (1 - tx) * (1 - ty) +
        height(i + 1, j) * tx * (1 - ty) +
        height(i, j + 1) * (1 - tx) * ty +
        height(i + 1, j + 1) * tx * ty
      )
    }
    return { band, size, originE, originN, sample }
  }
}
