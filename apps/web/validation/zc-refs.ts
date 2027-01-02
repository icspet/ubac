import { fromArrayBuffer, fromUrl } from 'geotiff'
import { ICGC_DTM_URL, toUtm, toUtm31 } from './icgc'

/**
 * Reference DEMs for T011, one per region, each of the same origin and resolution as the
 * Mapterhorn source it is compared with. A reference answers one question: the height at a
 * place given as metres east and north of a point. Everything else (the Horn windows, the pixel
 * sizes of each zoom) is built on top of that in `zc.validation.ts`.
 */
export interface RefDem {
  /** What the reference is, for the report. */
  source: string
  /** Native cell of the product, metres. */
  native: number
  /** Height in metres at (dE, dN) metres east and north of the point. NaN where there is no data. */
  height: (dE: number, dN: number) => number
}

export interface RefOpener {
  /** Opens the reference around a point. Throws when it has no data there. */
  open: (lat: number, lon: number) => Promise<RefDem>
}

/** Half width of the window fetched around each point, metres. Widest Horn window used is 45 m. */
export const REACH = 45

const R = 6378137
const NODATA = -500

/** A north-up raster in a metric CRS. `x0` and `y0` are the outer edges of the first cell. */
export interface Grid {
  x0: number
  y0: number
  res: number
  w: number
  h: number
  data: ArrayLike<number>
}

/** Bilinear height at a CRS position, NaN if a neighbour is missing or no data. */
export function bilinear(g: Grid, e: number, n: number): number {
  const fx = (e - g.x0) / g.res - 0.5
  const fy = (g.y0 - n) / g.res - 0.5
  const i = Math.floor(fx)
  const j = Math.floor(fy)
  if (i < 0 || j < 0 || i + 1 >= g.w || j + 1 >= g.h) return Number.NaN
  const tx = fx - i
  const ty = fy - j
  const v = (a: number, b: number) => g.data[b * g.w + a] ?? Number.NaN
  const a = v(i, j)
  const b = v(i + 1, j)
  const c = v(i, j + 1)
  const d = v(i + 1, j + 1)
  if (![a, b, c, d].every((x) => x > NODATA)) return Number.NaN
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
}

/**
 * Maps true east and north offsets to the CRS axes by finite differences, so the grid's
 * convergence and scale are kept. `project` gives CRS metres for a position.
 */
async function frame(
  project: (lat: number, lon: number) => Promise<{ e: number; n: number }>,
  lat: number,
  lon: number,
) {
  const step = 100
  const dLat = ((step / R) * 180) / Math.PI
  const dLon = dLat / Math.cos((lat * Math.PI) / 180)
  const [p0, pn, pe] = await Promise.all([
    project(lat, lon),
    project(lat + dLat, lon),
    project(lat, lon + dLon),
  ])
  const m = [
    (pe.e - p0.e) / step,
    (pn.e - p0.e) / step,
    (pe.n - p0.n) / step,
    (pn.n - p0.n) / step,
  ] as const
  return (dE: number, dN: number) => ({
    e: p0.e + m[0] * dE + m[1] * dN,
    n: p0.n + m[2] * dE + m[3] * dN,
  })
}

async function dem(
  source: string,
  native: number,
  project: (lat: number, lon: number) => Promise<{ e: number; n: number }>,
  lat: number,
  lon: number,
  grid: Grid,
): Promise<RefDem> {
  const at = await frame(project, lat, lon)
  return {
    source,
    native,
    height: (dE, dN) => {
      const p = at(dE, dN)
      return bilinear(grid, p.e, p.n)
    },
  }
}

async function getJson<T>(url: string, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      return (await res.json()) as T
    } catch (error) {
      if (i >= tries - 1) throw error
      await new Promise((r) => setTimeout(r, 700 * (i + 1)))
    }
  }
}

// ---- Catalonia: ICGC LiDAR 5 m, UTM 31N, one COG read by range.

export function icgc(): RefOpener {
  let tiffP: ReturnType<typeof fromUrl> | undefined
  return {
    async open(lat, lon) {
      tiffP ??= fromUrl(ICGC_DTM_URL)
      const tiff = await tiffP
      const image = await tiff.getImage()
      const [x0, y0] = image.getOrigin()
      const project = async (a: number, b: number) => toUtm31(a, b)
      const c = toUtm31(lat, lon)
      const half = Math.ceil(REACH / 5) + 3
      const col = Math.floor((c.e - (x0 ?? 0)) / 5)
      const row = Math.floor(((y0 ?? 0) - c.n) / 5)
      const size = 2 * half + 1
      const [band] = (await tiff.readRasters({
        window: [col - half, row - half, col + half + 1, row + half + 1],
        samples: [0],
      })) as unknown as [Float32Array]
      const grid: Grid = {
        x0: (x0 ?? 0) + (col - half) * 5,
        y0: (y0 ?? 0) - (row - half) * 5,
        res: 5,
        w: size,
        h: size,
        data: band,
      }
      return dem('ICGC LiDAR 5 m 2021-2023', 5, project, lat, lon, grid)
    },
  }
}

// ---- Aragon: IGN Spain MDT05 through the IDEE WCS (the only open MDT service; MDT02 is not served).

export function mdt05(): RefOpener {
  return {
    async open(lat, lon) {
      const project = async (a: number, b: number) => toUtm(a, b, -3)
      const c = toUtm(lat, lon, -3)
      const e0 = Math.floor((c.e - REACH - 10) / 5) * 5
      const n0 = Math.floor((c.n - REACH - 10) / 5) * 5
      const e1 = e0 + 2 * Math.ceil((REACH + 10) / 5) * 5
      const n1 = n0 + 2 * Math.ceil((REACH + 10) / 5) * 5
      const url =
        'https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage' +
        `&CoverageId=Elevacion25830_5&subset=x(${e0},${e1})&subset=y(${n0},${n1})&format=image/tiff`
      let res: Response | undefined
      for (let i = 0; i < 4; i++) {
        res = await fetch(url)
        if (res.ok) break
        await new Promise((r) => setTimeout(r, 700 * (i + 1)))
      }
      if (!res?.ok) throw new Error(`IDEE WCS ${res?.status}`)
      const tiff = await fromArrayBuffer(await res.arrayBuffer())
      const image = await tiff.getImage()
      const [gx, gy] = image.getOrigin()
      const [rx] = image.getResolution()
      const [raw] = (await tiff.readRasters({ samples: [0] })) as unknown as [ArrayLike<number>]
      // The WCS fills what lies outside Spain (France, Andorra) with 0. Copy to floats so NaN holds.
      const band = Float32Array.from(raw, (v) => (Math.abs(v) < 1 ? Number.NaN : v))
      const grid: Grid = {
        x0: gx ?? 0,
        y0: gy ?? 0,
        res: Math.abs(rx ?? 5),
        w: image.getWidth(),
        h: image.getHeight(),
        data: band,
      }
      return dem('IGN MDT05 (IDEE WCS Elevacion25830_5)', 5, project, lat, lon, grid)
    },
  }
}

// ---- France: IGN LiDAR HD MNT (0.5 m) through the geoplateforme WMS-R. Only where it has data.

const A = 6378137
const F = 1 / 298.257222101
const ECC = Math.sqrt(2 * F - F * F)
const rad = (d: number) => (d * Math.PI) / 180
const mm = (p: number) => Math.cos(p) / Math.sqrt(1 - ECC * ECC * Math.sin(p) ** 2)
const tt = (p: number) =>
  Math.tan(Math.PI / 4 - p / 2) / ((1 - ECC * Math.sin(p)) / (1 + ECC * Math.sin(p))) ** (ECC / 2)
const LN =
  (Math.log(mm(rad(44))) - Math.log(mm(rad(49)))) / (Math.log(tt(rad(44))) - Math.log(tt(rad(49))))
const LF = mm(rad(44)) / (LN * tt(rad(44)) ** LN)
const LR0 = A * LF * tt(rad(46.5)) ** LN

/** RGF93 / Lambert-93 (EPSG:2154) metres. */
export function lambert93(lat: number, lon: number): { e: number; n: number } {
  const r = A * LF * tt(rad(lat)) ** LN
  const g = LN * rad(lon - 3)
  return { e: 700000 + r * Math.sin(g), n: 6600000 + LR0 - r * Math.cos(g) }
}

export const FRANCE_LIDAR_LAYER = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'

export async function wmsGrid(layer: string, e0: number, n0: number, size: number, res: number) {
  const px = Math.round(size / res)
  const u = new URL('https://data.geopf.fr/wms-r/wms')
  for (const [k, v] of Object.entries({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetMap',
    LAYERS: layer,
    STYLES: '',
    CRS: 'EPSG:2154',
    BBOX: `${e0},${n0},${e0 + size},${n0 + size}`,
    WIDTH: String(px),
    HEIGHT: String(px),
    FORMAT: 'image/x-bil;bits=32',
  }))
    u.searchParams.set(k, v)
  let last = ''
  for (let i = 0; i < 4; i++) {
    const res2 = await fetch(u)
    if (res2.ok && (res2.headers.get('content-type') ?? '').includes('bil')) {
      const buf = await res2.arrayBuffer()
      return new Float32Array(buf)
    }
    last = `${res2.status} ${res2.headers.get('content-type')}`
    await new Promise((r) => setTimeout(r, 700 * (i + 1)))
  }
  throw new Error(`IGN WMS ${last}`)
}

/**
 * LiDAR HD MNT where the WMS has it for the whole window, otherwise no reference. The RGE ALTI
 * layer of the same service is not used as a fallback: it disagreed with Mapterhorn by 70 to
 * 200 m in height at 8 of 11 points where it was tried, so it does not describe the same ground.
 */
export function franceLidar(): RefOpener {
  return {
    async open(lat, lon) {
      const project = async (a: number, b: number) => lambert93(a, b)
      const c = lambert93(lat, lon)
      const half = Math.ceil(REACH + 10)
      const e0 = Math.floor(c.e) - half
      const n0 = Math.floor(c.n) - half
      const size = 2 * half
      const data = await wmsGrid(FRANCE_LIDAR_LAYER, e0, n0, size, 0.5)
      if (!data.every((v) => v > NODATA)) throw new Error('LiDAR HD has no height here')
      const px = Math.round(size / 0.5)
      const grid: Grid = { x0: e0, y0: n0 + size, res: 0.5, w: px, h: px, data }
      return dem('IGN LiDAR HD MNT 0.5 m (WMS-R)', 0.5, project, lat, lon, grid)
    },
  }
}

// ---- Switzerland: swissALTI3D 0.5 m COG tiles from the swisstopo STAC, LV95.

interface StacItem {
  id: string
  properties: { datetime: string }
  assets: Record<string, { href: string; 'eo:gsd'?: number }>
}

export function swissAlti3d(items: Map<string, string>): RefOpener {
  const tiffs = new Map<string, ReturnType<typeof fromUrl>>()
  const lv95 = async (a: number, b: number) => {
    const r = await getJson<{ easting: string; northing: string }>(
      `https://geodesy.geo.admin.ch/reframe/wgs84tolv95?easting=${b}&northing=${a}&format=json`,
    )
    return { e: Number(r.easting), n: Number(r.northing) }
  }
  return {
    async open(lat, lon) {
      const stac = await getJson<{ features: StacItem[] }>(
        `https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?bbox=${lon},${lat},${lon},${lat}&limit=20`,
      )
      const item = [...stac.features].sort((a, b) =>
        b.properties.datetime.localeCompare(a.properties.datetime),
      )[0]
      if (!item) throw new Error('swissALTI3D has no tile here')
      const asset =
        Object.values(item.assets).find((a) => a.href.endsWith('.tif') && a['eo:gsd'] === 0.5) ??
        Object.values(item.assets).find((a) => a.href.endsWith('.tif'))
      if (!asset) throw new Error(`no tif in ${item.id}`)
      items.set(item.id, asset.href)
      let tp = tiffs.get(asset.href)
      if (!tp) {
        tp = fromUrl(asset.href)
        tiffs.set(asset.href, tp)
      }
      const tiff = await tp
      const image = await tiff.getImage()
      const [ox, oy] = image.getOrigin()
      const [rx] = image.getResolution()
      const res = Math.abs(rx ?? 0.5)
      const c = await lv95(lat, lon)
      const half = Math.ceil((REACH + 10) / res)
      const col = Math.floor((c.e - (ox ?? 0)) / res)
      const row = Math.floor(((oy ?? 0) - c.n) / res)
      if (
        col - half < 0 ||
        row - half < 0 ||
        col + half + 1 > image.getWidth() ||
        row + half + 1 > image.getHeight()
      )
        throw new Error('window crosses the edge of the swissALTI3D tile')
      const size = 2 * half + 1
      const [band] = (await tiff.readRasters({
        window: [col - half, row - half, col + half + 1, row + half + 1],
        samples: [0],
      })) as unknown as [Float32Array]
      const grid: Grid = {
        x0: (ox ?? 0) + (col - half) * res,
        y0: (oy ?? 0) - (row - half) * res,
        res,
        w: size,
        h: size,
        data: band,
      }
      return dem(`swissALTI3D ${res} m (${item.id})`, res, lv95, lat, lon, grid)
    },
  }
}
