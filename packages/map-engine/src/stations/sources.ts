/**
 * The sources of the stations. One is taken away by taking it from this list (spec 020, FR-014).
 */
import { METEOCAT_STATIONS_URL, meteocatReadingsUrl, readMeteocat } from './meteocat'
import { nivoFiles } from './meteofrance'
import type { Station, StationSourceId } from './stations'

export interface StationDeps {
  /** A request that says nothing of the user, given by the app. */
  get: (url: string) => Promise<Response>
  /** Reads the French files off the main thread. */
  readNivo: (files: ArrayBuffer[], now: number) => Promise<Station[]>
}

export interface StationSource {
  id: StationSourceId
  name: string
  /** Where its data and licence are. */
  url: string
  /** Said after its name in the credit of the map. */
  licence?: string
  load: (deps: StationDeps, now: number) => Promise<Station[]>
}

async function ok(response: Promise<Response>, what: string): Promise<Response> {
  const answer = await response
  if (!answer.ok) throw new Error(`${what} answered HTTP ${answer.status}`)
  return answer
}

export const STATION_SOURCES: readonly StationSource[] = [
  {
    id: 'meteofrance',
    name: 'Météo-France',
    url: 'https://www.data.gouv.fr/datasets/archive-reseau-nivo-meteorologique',
    licence: 'Licence Ouverte 2.0',
    load: async ({ get, readNivo }, now) => {
      const files = await Promise.all(
        nivoFiles(now).map(async ({ url, mayBeMissing }) => {
          const response = await get(url)
          if (mayBeMissing && response.status === 404) return []
          return [await (await ok(Promise.resolve(response), url)).arrayBuffer()]
        }),
      )
      return readNivo(files.flat(), now)
    },
  },
  {
    id: 'meteocat',
    name: 'Meteocat',
    url: 'https://analisi.transparenciacatalunya.cat/d/nzvn-apee',
    load: async ({ get }, now) => {
      const json = async (url: string) => (await ok(get(url), 'Meteocat')).json()
      const [readings, stations] = await Promise.all([
        json(meteocatReadingsUrl(now)),
        json(METEOCAT_STATIONS_URL),
      ])
      return readMeteocat(readings, stations, now)
    },
  },
]
