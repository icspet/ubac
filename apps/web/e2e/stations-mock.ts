/** Stands in for both snow station sources (spec 020), with invented stations: no test asks them. */
import { gzipSync } from 'node:zlib'
import type { BrowserContext, Page } from '@playwright/test'

export const NIVO_FILES = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/**'
export const METEOCAT_API = 'https://analisi.transparenciacatalunya.cat/**'

const HOUR = 3_600_000

export interface Invented {
  name: string
  lng: number
  lat: number
  altitude: number | null
  cm: number
  /** How long ago it was measured. */
  hours: number
}

/** Météo-France's: in metres, its names as it writes them. */
export const FRENCH: Invented[] = [
  { name: 'TEST COL_NIVO', lng: 0.8, lat: 42.72, altitude: 2000, cm: 120, hours: 30 },
  { name: 'Zero Plat', lng: 1.02, lat: 42.6, altitude: null, cm: 0, hours: 30 },
]

/** Meteocat's: in centimetres. */
export const CATALAN: Invented[] = [
  { name: 'Upper Lake (2.400 m)', lng: 0.62, lat: 42.62, altitude: 2400, cm: 45, hours: 1 },
  { name: 'Lower Wood', lng: 0.86, lat: 42.52, altitude: 1500, cm: 12, hours: 2 },
  { name: 'Too Old', lng: 0.75, lat: 42.66, altitude: 1800, cm: 99, hours: 50 },
]

export interface StationsMock {
  /** The clock of the page: the readings are this old by it. */
  now?: number
  french?: Invented[]
  catalan?: Invented[]
  /** A source that answers with this status, or waits. */
  meteofrance?: () => number | Promise<number>
  meteocat?: () => number | Promise<number>
}

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19)

function nivo(stations: Invented[], now: number): Buffer {
  const rows = stations.map(
    (s, i) =>
      `${s.lat};${s.lng};${7000 + i};${s.altitude ?? ''};${s.name};${utc(now - s.hours * HOUR)}Z;${s.cm / 100}`,
  )
  return gzipSync(
    ['lat;lon;geo_id_wmo;Altitude;name;validity_time;ht_neige', ...rows, ''].join('\n'),
  )
}

/** What was asked, to say that nothing is until the view is picked. */
export async function mockStations(target: Page | BrowserContext, mock: StationsMock = {}) {
  const asked: string[] = []
  const now = () => mock.now ?? Date.now()
  const headers = { 'access-control-allow-origin': '*' }
  await target.route(NIVO_FILES, async (route) => {
    asked.push(route.request().url())
    const status = (await mock.meteofrance?.()) ?? 200
    await route.fulfill({
      status,
      headers,
      contentType: 'application/octet-stream',
      body: status === 200 ? nivo(mock.french ?? FRENCH, now()) : '',
    })
  })
  await target.route(METEOCAT_API, async (route) => {
    const url = route.request().url()
    asked.push(url)
    const status = (await mock.meteocat?.()) ?? 200
    const catalan = mock.catalan ?? CATALAN
    const json = url.includes('yqwd-vj5e')
      ? catalan.map((s, i) => ({
          codi_estacio: `T${i}`,
          nom_estacio: s.name,
          latitud: String(s.lat),
          longitud: String(s.lng),
          altitud: String(s.altitude),
        }))
      : catalan.map((s, i) => ({
          codi_estacio: `T${i}`,
          data_lectura: utc(now() - s.hours * HOUR),
          valor_lectura: String(s.cm),
        }))
    await route.fulfill(status === 200 ? { json, headers } : { status, headers, body: '' })
  })
  return asked
}
