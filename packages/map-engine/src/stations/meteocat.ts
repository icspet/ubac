/** The automatic network of Meteocat (XEMA): snow depth in cm, hours in UTC with no zone. */
import { latestByStation, numberIn, SHOWN_HOURS, type Station } from './stations'

const API = 'https://analisi.transparenciacatalunya.cat/resource'
const SNOW_DEPTH = '38'
/** Well over the half hours of 48 h at the stations that measure snow. Newest first. */
const MOST_ROWS = '5000'

export const METEOCAT_STATIONS_URL = `${API}/yqwd-vj5e.json?${new URLSearchParams({
  $select: 'codi_estacio,nom_estacio,latitud,longitud,altitud',
  $limit: MOST_ROWS,
})}`

export function meteocatReadingsUrl(now: number): string {
  const since = new Date(now - SHOWN_HOURS * 3_600_000).toISOString().slice(0, 19)
  return `${API}/nzvn-apee.json?${new URLSearchParams({
    $select: 'codi_estacio,data_lectura,valor_lectura',
    $where: `codi_variable='${SNOW_DEPTH}' AND data_lectura > '${since}'`,
    $order: 'data_lectura DESC',
    $limit: MOST_ROWS,
  })}`
}

type Row = Record<string, string | undefined>

function rowsOf(answer: unknown, what: string): Row[] {
  if (!Array.isArray(answer)) throw new Error(`Meteocat ${what}: the answer is not a list`)
  return answer as Row[]
}

export function readMeteocat(readings: unknown, stations: unknown, now: number): Station[] {
  const table = new Map(rowsOf(stations, 'stations').map((row) => [row.codi_estacio, row]))
  return latestByStation(
    rowsOf(readings, 'readings').flatMap((row) => {
      const station = table.get(row.codi_estacio)
      if (!station) return []
      const altitude = numberIn(station.altitud)
      return {
        id: `meteocat:${row.codi_estacio}`,
        source: 'meteocat' as const,
        name: station.nom_estacio ?? '',
        lat: numberIn(station.latitud),
        lon: numberIn(station.longitud),
        altitude: Number.isFinite(altitude) ? altitude : null,
        depthCm: Math.round(numberIn(row.valor_lectura)),
        time: Date.parse(`${row.data_lectura}Z`),
      }
    }),
    now,
  )
}
