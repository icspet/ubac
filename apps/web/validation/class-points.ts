/**
 * Extra points for T018 (SC-002 on the precomputed class tiles). They are drawn from a seeded
 * random generator inside a disc around each massif, so no point is chosen by looking at the
 * reference slope, its class, or the class tile: only the massif centre, the radius and the seed
 * decide. The five control points of T010 (`points.ts`) are used as they were.
 */
import type { ControlPoint } from './points'

export const SEED = 20_261_219
export const RADIUS_M = 2500
export const POINTS_PER_MASSIF = 6
/**
 * Candidates drawn per massif. A candidate with no ICGC cell (the massif sits on a border, and the
 * model stops at Catalonia) is skipped in drawing order, and the first `POINTS_PER_MASSIF` with data
 * are kept. That tests the reference footprint, never a class.
 */
export const CANDIDATES_PER_MASSIF = 14

/** Massif centres in the Catalan Pyrenees, where the ICGC 5 m model exists. */
export const MASSIFS: { name: string; lat: number; lon: number }[] = [
  { name: 'Pica d’Estats', lat: 42.6668, lon: 1.399 },
  { name: 'Besiberri Sud', lat: 42.6042, lon: 0.8471 },
  { name: 'Puigmal', lat: 42.3845, lon: 2.1186 },
  { name: 'Pedraforca', lat: 42.2408, lon: 1.7019 },
  { name: 'Pla de Beret', lat: 42.704, lon: 0.9336 },
  { name: 'Tuc de Colomers', lat: 42.652, lon: 0.9894 },
  { name: 'Montsent de Pallars', lat: 42.674, lon: 1.233 },
  { name: 'Comaloforno', lat: 42.5706, lon: 0.8241 },
]

/** Massif centres in the French Alps, from north to south, where the IGN has its LiDAR HD model. */
export const ALPINE_MASSIFS: typeof MASSIFS = [
  { name: 'Aiguilles Rouges', lat: 45.982, lon: 6.866 },
  { name: 'Aiguille du Midi', lat: 45.879, lon: 6.887 },
  { name: 'Grande Casse', lat: 45.405, lon: 6.827 },
  { name: 'Belledonne', lat: 45.171, lon: 5.991 },
  { name: 'Mont Thabor', lat: 45.114, lon: 6.564 },
  { name: 'La Meije', lat: 45.004, lon: 6.308 },
  { name: 'Barre des Écrins', lat: 44.922, lon: 6.36 },
  { name: 'Mont Gélas', lat: 44.122, lon: 7.385 },
]

/** mulberry32: a small seeded generator, enough to be repeatable. */
function random(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const M_PER_DEG = 111_320

export function candidatePoints(): ControlPoint[][] {
  const next = random(SEED)
  const all: ControlPoint[][] = []
  for (const massif of MASSIFS) {
    const points: ControlPoint[] = []
    for (let i = 0; i < CANDIDATES_PER_MASSIF; i++) {
      // Uniform over the disc: the radius takes a square root.
      const r = RADIUS_M * Math.sqrt(next())
      const angle = 2 * Math.PI * next()
      const lat = massif.lat + (r * Math.cos(angle)) / M_PER_DEG
      const lon =
        massif.lon + (r * Math.sin(angle)) / (M_PER_DEG * Math.cos((massif.lat * Math.PI) / 180))
      points.push({
        name: massif.name,
        band: 'random',
        lat: Math.round(lat * 1e5) / 1e5,
        lon: Math.round(lon * 1e5) / 1e5,
      })
    }
    all.push(points)
  }
  return all
}
