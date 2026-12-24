/**
 * The public services of summer aerial photo, each with the ground it paints. Adding one is adding
 * an entry. Before the app is published, the permission of each has to be confirmed (spec 013,
 * FR-010).
 */
import type { TileId } from '../slope/core'
import { ANDORRA_SOUTH, BORDER, FRANCE_NORTH, type Line, SPAIN_SOUTH } from './outline'

/** Closed rings of [longitude, latitude], filled by the even-odd rule: a ring inside is a hole. */
export type Area = readonly Line[]

export type AerialServiceId = 'pnoa' | 'ign' | 'icgc'

export interface AerialService {
  id: AerialServiceId
  /** As the legend names it. */
  name: string
  /** The first level with the photo itself. Under it the service gives blurry satellite images. */
  photoFrom: number
  /** The last level with detail. Nearer than that, the map enlarges it. */
  maxzoom: number
  url: (tile: TileId) => string
  /** HTML, in the words the licence asks for: one for each source of what the service shows. */
  credit: readonly string[]
  area: Area
}

/** Under this zoom the relief shows: from far away the photo would be a loose patch. */
export const AERIAL_MIN_ZOOM = 9

const link = (href: string, text: string) => `<a href="${href}">${text}</a>`

/** The two ends of Andorra's border with Spain are points of `BORDER`. */
const onBorder = ([lng, lat]: Line[number]) =>
  BORDER.findIndex((point) => point[0] === lng && point[1] === lat)
const WEST_END = onBorder(ANDORRA_SOUTH[0] as Line[number])
const EAST_END = onBorder(ANDORRA_SOUTH.at(-1) as Line[number])

const andorra: Line = [...BORDER.slice(WEST_END, EAST_END + 1), ...ANDORRA_SOUTH.toReversed()]

/**
 * One ring, round the south of Andorra. A hole in a ring along the French border would leave the
 * two edges together there, and count Spain where it has no ground.
 */
const spain: Line = [
  ...BORDER.slice(0, WEST_END),
  ...ANDORRA_SOUTH,
  ...BORDER.slice(EAST_END + 1),
  ...SPAIN_SOUTH.toReversed(),
]

const PNOA_CREDIT =
  // The words of the service's own AccessConstraints.
  link('https://www.scne.es/', 'PNOA CC BY 4.0 scne.es')

/** The order is the order of the map, bottom to top. */
export const AERIAL_SERVICES: readonly AerialService[] = [
  {
    id: 'pnoa',
    name: 'PNOA (Spain)',
    photoFrom: 14,
    maxzoom: 19,
    url: ({ z, x, y }) =>
      'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0' +
      '&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg' +
      `&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}`,
    credit: [PNOA_CREDIT],
    area: [spain],
  },
  {
    id: 'ign',
    name: 'IGN (France)',
    photoFrom: 13,
    maxzoom: 19,
    url: ({ z, x, y }) =>
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
      '&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM' +
      `&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`,
    credit: [
      `${link('https://geoservices.ign.fr/', 'IGN France, ORTHOPHOTOS')}, ` +
        link('https://www.etalab.gouv.fr/licence-ouverte-open-licence/', 'Licence Ouverte 2.0'),
    ],
    area: [[...BORDER, ...FRANCE_NORTH.toReversed()]],
  },
  {
    id: 'icgc',
    name: 'ICGC (Andorra)',
    photoFrom: 14,
    // Its detail ends between z15 and z18, by the place; at z18 parts of Andorra are blank.
    maxzoom: 17,
    url: ({ z, x, y }) =>
      `https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/orto/MON3857NW/${z}/${x}/${y}.png`,
    // Its base map is several sources in Andorra: EOxCloudless where there is nothing finer, whose
    // licence is non-commercial (spec 013), and in part the Spanish photo.
    credit: [
      link('https://www.icgc.cat/ca/Geoinformacio-i-mapes/Servei-de-Mapa-Base', 'ICGC base map'),
      `EOxCloudless ${link('https://cloudless.eox.at', 'https://cloudless.eox.at')} by EOX IT ` +
        'Services GmbH (Contains modified Copernicus Sentinel data 2024), ' +
        link('https://cloudless.eox.at/license-non-commercial', 'CC BY-NC-SA 4.0'),
      PNOA_CREDIT,
    ],
    area: [andorra],
  },
]

export function aerialService(id: AerialServiceId): AerialService {
  const found = AERIAL_SERVICES.find((service) => service.id === id)
  if (!found) throw new Error(`No aerial photo service: ${id}`)
  return found
}
