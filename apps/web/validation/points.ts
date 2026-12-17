/**
 * Control points for T010. One per slope band. Each was picked by scanning the ICGC 5 m DEM
 * around a named massif for a cell that sits on a smooth face (slope varies by under 3 degrees
 * over a 35 m window) and falls near the middle of the band. The name is the nearest named
 * feature, not a surveyed landmark.
 */
export interface ControlPoint {
  name: string
  band: string
  lat: number
  lon: number
}

export const POINTS: ControlPoint[] = [
  { name: 'Pla de Beret ski area (Val d\u2019Aran)', band: '<30', lat: 42.70406, lon: 0.93361 },
  { name: 'Besiberri Sud massif (Vall de Boi)', band: '30-35', lat: 42.60418, lon: 0.84707 },
  { name: 'Puigmal (Ripolles)', band: '35-40', lat: 42.38453, lon: 2.11863 },
  { name: 'Pedraforca (Bergueda)', band: '40-45', lat: 42.24084, lon: 1.70193 },
  { name: 'Pica d\u2019Estats (Pallars Sobira)', band: '>45', lat: 42.6668, lon: 1.39902 },
]

/**
 * Extra points from the same scan (the best cell per band in four more massifs, plus the
 * unused ones from the five above). They are not part of the SC-002 verdict. They show whether
 * the differences have a direction.
 */
const EXTRA: [string, string, number, number][] = [
  ['Pla de Beret ski area', '30-35', 42.70557, 0.93734],
  ['Pla de Beret ski area', '35-40', 42.70476, 0.93261],
  ['Pla de Beret ski area', '40-45', 42.70567, 0.93783],
  ['Pla de Beret ski area', '>45', 42.7055, 0.93869],
  ['Pica d’Estats', '<30', 42.66819, 1.39844],
  ['Pica d’Estats', '30-35', 42.66813, 1.39746],
  ['Pica d’Estats', '35-40', 42.66496, 1.39608],
  ['Pica d’Estats', '40-45', 42.66573, 1.39606],
  ['Pedraforca', '<30', 42.23775, 1.70393],
  ['Pedraforca', '30-35', 42.2383, 1.70053],
  ['Pedraforca', '35-40', 42.24286, 1.70153],
  ['Pedraforca', '>45', 42.24177, 1.7007],
  ['Puigmal', '<30', 42.3825, 2.11793],
  ['Puigmal', '30-35', 42.38495, 2.11443],
  ['Puigmal', '40-45', 42.38103, 2.11503],
  ['Puigmal', '>45', 42.38117, 2.11545],
  ['Besiberri Sud', '<30', 42.60641, 0.85065],
  ['Besiberri Sud', '35-40', 42.60871, 0.8485],
  ['Besiberri Sud', '40-45', 42.60755, 0.84689],
  ['Besiberri Sud', '>45', 42.60531, 0.84984],
]

export const SUPPLEMENTARY: ControlPoint[] = EXTRA.map(([name, band, lat, lon]) => ({
  name,
  band,
  lat,
  lon,
}))
