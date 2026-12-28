/** The snow and weather network of Météo-France: one file a UTC year, semicolons, metres. */
import { latestByStation, numberIn, type Station } from './stations'

const fileOf = (year: number) =>
  `https://meteofrance.s3.sbg.io.cloud.ovh.net/data/OBS/NIVOSE/nivo_${year}.csv.gz`

/**
 * The files that hold the last 48 hours. On 1 and 2 January they are those of two years, and the
 * new one may not be there yet.
 */
export function nivoFiles(now: number): { url: string; mayBeMissing: boolean }[] {
  const date = new Date(now)
  const year = date.getUTCFullYear()
  const turning = date.getUTCMonth() === 0 && date.getUTCDate() <= 2
  const current = { url: fileOf(year), mayBeMissing: turning }
  return turning ? [current, { url: fileOf(year - 1), mayBeMissing: false }] : [current]
}

const COLUMNS = ['lat', 'lon', 'geo_id_wmo', 'Altitude', 'name', 'validity_time', 'ht_neige']

function* readingsOf(text: string): Generator<Station> {
  const [header = '', ...rows] = text.split(/\r?\n/)
  const names = header.split(';')
  const at = COLUMNS.map((column) => {
    const index = names.indexOf(column)
    // A changed file must never read as stations with no snow.
    if (index < 0) throw new Error(`The Météo-France file has no column ${column}`)
    return index
  }) as [number, number, number, number, number, number, number]
  for (const row of rows) {
    const cells = row.split(';')
    const [lat, lon, code, altitude, name, time, depth] = at.map((i) => cells[i] ?? '') as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ]
    const metres = numberIn(depth)
    // Before rounding, which would take a little under zero for zero.
    if (!(metres >= 0) || code === '') continue
    yield {
      id: `meteofrance:${code}`,
      source: 'meteofrance',
      name,
      lat: numberIn(lat),
      lon: numberIn(lon),
      altitude: Number.isFinite(numberIn(altitude)) ? numberIn(altitude) : null,
      depthCm: Math.round(metres * 100),
      time: Date.parse(time),
    }
  }
}

/** The stations of one or two of its files. Rows are in no order of time. */
export function readNivo(files: readonly string[], now: number): Station[] {
  return latestByStation(
    files.flatMap((file) => [...readingsOf(file)]),
    now,
  )
}
