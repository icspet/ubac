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
  /** The last level with detail. Nearer than that, the map enlarges it. */
  maxzoom: number
  url: (tile: TileId) => string
  /** HTML, in the words the licence asks for. */
  credit: string
  area: Area
}

/** Under this zoom the relief shows: from far away the photo would be a loose patch. */
export const AERIAL_MIN_ZOOM = 9

const link = (href: string, text: string) => `<a href="${href}">${text}</a>`

/** The two ends of Andorra's border with Spain are points of `BORDER`. */
const onBorder = ([lng, lat]: readonly [number, number]) =>
  BORDER.findIndex((point) => point[0] === lng && point[1] === lat)
const andorra: Line = [
  ...BORDER.slice(
    onBorder(ANDORRA_SOUTH[0] as Line[number]),
    onBorder(ANDORRA_SOUTH.at(-1) as Line[number]) + 1,
  ),
  ...ANDORRA_SOUTH.toReversed(),
]

/** The order is the order of the map, bottom to top. */
export const AERIAL_SERVICES: readonly AerialService[] = [
  {
    id: 'pnoa',
    name: 'PNOA (Spain)',
    maxzoom: 19,
    url: ({ z, x, y }) =>
      'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0' +
      '&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg' +
      `&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}`,
    // The words of the service's own AccessConstraints.
    credit: link('https://www.scne.es/', 'PNOA CC BY 4.0 scne.es'),
    area: [[...BORDER, ...SPAIN_SOUTH.toReversed()], andorra],
  },
  {
    id: 'ign',
    name: 'IGN (France)',
    maxzoom: 19,
    url: ({ z, x, y }) =>
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
      '&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM' +
      `&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`,
    credit:
      `${link('https://geoservices.ign.fr/', 'IGN France, ORTHOPHOTOS')}, ` +
      link('https://www.etalab.gouv.fr/licence-ouverte-open-licence/', 'Licence Ouverte 2.0'),
    area: [[...BORDER, ...FRANCE_NORTH.toReversed()]],
  },
  {
    id: 'icgc',
    name: 'ICGC (Andorra)',
    // Its detail ends between z15 and z18, by the place; at z18 parts of Andorra are blank.
    maxzoom: 17,
    url: ({ z, x, y }) =>
      `https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/orto/MON3857NW/${z}/${x}/${y}.png`,
    // No licence named: that of its imagery outside Catalonia is not confirmed (spec 013).
    credit: link(
      'https://www.icgc.cat/ca/Geoinformacio-i-mapes/Servei-de-Mapa-Base',
      'ICGC base map',
    ),
    area: [andorra],
  },
]

export function aerialService(id: AerialServiceId): AerialService {
  const found = AERIAL_SERVICES.find((service) => service.id === id)
  if (!found) throw new Error(`No aerial photo service: ${id}`)
  return found
}
