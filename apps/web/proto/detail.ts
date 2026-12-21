// Prototype for #139 and #170. Not for production.
import 'maplibre-gl/dist/maplibre-gl.css'
import { baseStyle } from '@ubac/map-engine'
import {
  decodeTerrariumTile, metersPerPixel, slopeDegreesPadded, tileCentreLatitude,
} from '@ubac/map-engine/slope'
import { addProtocol, Map as MapLibreMap } from 'maplibre-gl'
import { PMTiles } from 'pmtiles'
import { decodeImage, encodePng } from '../../../packages/map-engine/src/slope/browser-image'
import { configureWorker } from '../src/map/worker'

const N = 512
const q = new URLSearchParams(location.search)
const opt = {
  place: q.get('place') ?? 'aneto', relief: Number(q.get('relief') ?? 12),
  slope: q.get('slope') ?? 'now', style: q.get('style') ?? 'A',
}
const places: Record<string, { center: [number, number]; zoom: number; pitch: number; bearing: number }> = {
  aneto: { center: [0.6575, 42.6385], zoom: 15, pitch: 55, bearing: 165 },
  midi: { center: [6.886, 45.8845], zoom: 15, pitch: 55, bearing: 160 },
  rosses: { center: [7.309, 46.0705], zoom: 15, pitch: 55, bearing: 180 },
}
const stats = { bytes: 0, tiles: 0, paint: [] as number[], dem: {} as Record<string, number> }

const archives = new Map<string, PMTiles>()
const open = (url: string) => { let a = archives.get(url); if (!a) { a = new PMTiles(url); archives.set(url, a) } return a }
const raw = async (z: number, x: number, y: number) => {
  const name = z <= 12 ? 'planet' : `6-${x >> (z - 6)}-${y >> (z - 6)}`
  const t = await open(`https://download.mapterhorn.com/${name}.pmtiles`).getZxy(z, x, y)
  if (t) { stats.bytes += t.data.byteLength; stats.tiles++ }
  return t?.data
}
interface Dem { grid: Float32Array; bytes?: ArrayBuffer; z: number }
const dems = new Map<string, Promise<Dem>>()
/** Elevation tile, upsampled from the finest parent where the source stops. */
function dem(z: number, x: number, y: number): Promise<Dem> {
  const key = `${z}/${x}/${y}`
  let p = dems.get(key)
  if (!p) {
    p = (async () => {
      const bytes = await raw(z, x, y)
      if (bytes) { stats.dem[z] = (stats.dem[z] ?? 0) + 1; return { grid: decodeTerrariumTile((await decodeImage(bytes)).data), bytes, z } }
      if (z <= 8) throw new Error(`no DEM ${key}`)
      const up = await dem(z - 1, x >> 1, y >> 1)
      const grid = new Float32Array(N * N)
      const at = (i: number, j: number) => up.grid[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))]!
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) grid[j * N + i] = bilinear(at, (x & 1) * 256 + (i + 0.5) / 2 - 0.5, (y & 1) * 256 + (j + 0.5) / 2 - 0.5)
      return { grid, z: up.z }
    })()
    dems.set(key, p)
  }
  return p
}
function bilinear(at: (i: number, j: number) => number, u: number, v: number) {
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv
}

/** Slope in degrees for a whole DEM tile plus `R` pixels around it. */
const R = 2
const slopes = new Map<string, Promise<Float32Array>>()
function slope(z: number, x: number, y: number) {
  const key = `${z}/${x}/${y}`
  let p = slopes.get(key)
  if (!p) {
    p = (async () => {
      const near = await Promise.all([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => dem(z, x + dx, y + dy))))
      const S = N + 2 * R, P = S + 2
      const pad = new Float32Array(P * P)
      for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
        const gx = i - R - 1 + N, gy = j - R - 1 + N
        pad[j * P + i] = near[((gy / N) | 0) * 3 + ((gx / N) | 0)]!.grid[(gy % N) * N + (gx % N)]!
      }
      return slopeDegreesPadded(pad, S, S, metersPerPixel(tileCentreLatitude(z, y), z))
    })()
    slopes.set(key, p)
  }
  return p
}
const hex = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
const stops: [number, [number, number, number]][] = [[30, hex('#F2D33B')], [35, hex('#F29A2E')], [40, hex('#E5482F')], [45, hex('#9B3FB5')], [50, hex('#4A2470')], [60, hex('#2A1245')]]
function colour(d: number, style: string): [number, number, number] | null {
  if (!(d >= 30)) return null
  let k = 0
  while (k < 4 && d >= stops[k + 1]![0]) k++
  if (style === 'now') return stops[Math.min(k, 3)]![1]
  if (style === 'A') return stops[k]![1]
  const [lo, a] = stops[k]!, [hi, b] = stops[k + 1]!
  const t = Math.min(1, (d - lo) / (hi - lo)) * (style === 'B' ? 0.45 : 1)
  return [0, 1, 2].map((c) => a[c]! + (b[c]! - a[c]!) * t) as [number, number, number]
}
configureWorker()
addProtocol('fine', async ({ url }) => {
  const [z, x, y] = url.slice(7).split('/').map(Number) as [number, number, number]
  const d = await dem(z, x, y)
  if (d.bytes) return { data: d.bytes.slice(0) }
  const out = new Uint8ClampedArray(N * N * 4)
  d.grid.forEach((m, i) => { const v = Math.round((m + 32768) * 256); out[i * 4] = v >> 16; out[i * 4 + 1] = (v >> 8) & 255; out[i * 4 + 2] = v & 255; out[i * 4 + 3] = 255 })
  return { data: await encodePng(out, N, N) }
})
addProtocol('paint', async ({ url }) => {
  const [mode, style, zs, xs, ys] = url.slice(8).split('/') as [string, string, string, string, string]
  const [z, x, y] = [zs, xs, ys].map(Number) as [number, number, number]
  const dz = Math.min(z, mode === 'now' || mode === 'smooth' ? 13 : Number(mode))
  const f = 2 ** (z - dz)
  const deg = await slope(dz, Math.floor(x / f), Math.floor(y / f))
  const t0 = performance.now()
  const S = N + 2 * R
  const at = (i: number, j: number) => deg[(j + R) * S + i + R]!
  const out = new Uint8ClampedArray(N * N * 4)
  const ox = (x % f) * (N / f), oy = (y % f) * (N / f)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = ox + (i + 0.5) / f, v = oy + (j + 0.5) / f
    const c = colour(mode === 'now' ? at(Math.floor(u), Math.floor(v)) : bilinear(at, u - 0.5, v - 0.5), style)
    if (c) { const o = (j * N + i) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255 }
  }
  stats.paint.push(performance.now() - t0)
  return { data: await encodePng(out, N, N) }
})
const style = baseStyle()
for (const id of ['ubac-dem', 'ubac-dem-hillshade']) style.sources[id] = { type: 'raster-dem', tiles: ['fine://{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 5, maxzoom: opt.relief }
style.sources['ubac-slope'] = { type: 'raster', tiles: [`paint://${opt.slope}/${opt.style}/{z}/{x}/{y}`], tileSize: 512, minzoom: 12, maxzoom: 16 }
style.layers = style.layers.filter((l) => ['background', 'hillshade', 'slope'].includes(l.id))
for (const l of style.layers) if (l.id === 'slope') { l.layout = { visibility: opt.slope === 'off' ? 'none' : 'visible' }; if (l.type === 'raster') l.paint = { ...l.paint, 'raster-opacity': Number(q.get('opacity') ?? 1) } }
for (const id of Object.keys(style.sources)) if (!['ubac-dem', 'ubac-dem-hillshade', 'ubac-slope'].includes(id)) delete style.sources[id]
const p = places[opt.place]!
const map = new MapLibreMap({ container: 'map', style, ...p, zoom: Number(q.get('zoom') ?? p.zoom), maxPitch: 80, attributionControl: false })
map.on('error', (e) => console.error(e.error))
Object.assign(window, { map, stats, api: { slope, dem } })
const ui = document.getElementById('ui')!
if (q.has('bare')) ui.remove()
else for (const [k, vs] of Object.entries({ place: Object.keys(places), relief: ['12', '14', '15', '16'], slope: ['off', 'now', 'smooth', '14', '15'], style: ['now', 'A', 'B', 'C'], opacity: ['1', '0.7', '0.5'] })) {
  const l = document.createElement('label'), s = document.createElement('select')
  l.append(`${k} `, s)
  for (const v of vs) s.add(new Option(v, v, false, v === (q.get(k) ?? String((opt as Record<string, unknown>)[k] ?? '1'))))
  s.onchange = () => { q.set(k, s.value); location.search = q.toString() }
  ui.append(l)
}
