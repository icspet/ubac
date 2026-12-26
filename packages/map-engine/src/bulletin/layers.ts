/**
 * The avalanche view on the map: the EAWS micro-regions painted with the official scale. These are
 * the only layers that use the `perill` colours. A region without a level is hatched, never coloured.
 */
import { grafit, perill } from '@ubac/design-tokens'
import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from 'maplibre-gl'
import { NAME_FONT, NAME_FONT_BOLD } from '../labels/fonts'
import type { DangerLevel } from './read'

export const BULLETIN_SOURCE = 'ubac-bulletin'
/**
 * The ground between two regions that neither covers (`scripts/bulletin_gaps.py`). The part where a
 * second service publishes has the id of its region.
 */
export const BULLETIN_GAPS_SOURCE = 'ubac-bulletin-gaps'
/** Its layers: by level, the highest level's chequer, and hatched. */
export const BULLETIN_GAPS = [
  'ubac-bulletin-gap-fill',
  'ubac-bulletin-gap-very-high',
  'ubac-bulletin-gap',
] as const
export const REGIONS_URL = 'https://static.avalanche.report/eaws-regions.pmtiles'

/** Ids start with `ubac-`, so that an open line stays above them (`trackBeforeId`).
 * The layers a tap looks a region up in: painted, hatched, and the ones under another service. */
export const BULLETIN_FILL = 'ubac-bulletin-fill'
export const BULLETIN_NONE = 'ubac-bulletin-none'
export const BULLETIN_OTHER = 'ubac-bulletin-other'

export const HATCH_IMAGE = 'ubac-hatch'
export const VERY_HIGH_IMAGE = 'ubac-very-high'

/**
 * METEOMONT and Livigno publish for ground that a regional service also covers. The map draws the
 * regional shapes only, so that no ground is painted twice, with the higher level of the two
 * (`paintedLevels`).
 */
const SECOND_SERVICE = [
  'IT-MeteoMont-01',
  'IT-MeteoMont-02',
  'IT-MeteoMont-04',
  'IT-MeteoMont-06',
  'IT-MeteoMont-10',
  'IT-MeteoMont-VA',
  'IT-25-SO-LI',
]

/** Empty for ground of no region. */
const id: ExpressionSpecification = ['coalesce', ['get', 'id'], '']
const isSecond: ExpressionSpecification = [
  'any',
  ...SECOND_SERVICE.map(
    (prefix): ExpressionSpecification => ['==', ['slice', id, 0, prefix.length], prefix],
  ),
]

/** Shapes carry their own start and end dates: old ones stay in the file. */
const inForce = (day: string): ExpressionSpecification => [
  'all',
  ['any', ['!', ['has', 'start_date']], ['<=', ['get', 'start_date'], day]],
  ['any', ['!', ['has', 'end_date']], ['>', ['get', 'end_date'], day]],
]

const among = (ids: string[]): ExpressionSpecification => ['in', id, ['literal', ids]]

export interface BulletinLayerState {
  day: string
  /** The painted level of each region that has one. */
  levels: ReadonlyMap<string, DangerLevel>
  /** While the ratings load nothing is marked: neither painted nor "No bulletin". */
  loading: boolean
}

export function bulletinLayers({ day, levels, loading }: BulletinLayerState): LayerSpecification[] {
  const rated = [...levels.keys()]
  const veryHigh = rated.filter((region) => levels.get(region) === 5)
  const source = { source: BULLETIN_SOURCE, 'source-layer': 'micro-regions' }
  const shown = (...also: ExpressionSpecification[]): FilterSpecification => [
    'all',
    inForce(day),
    ['!', isSecond],
    ...also,
  ]
  const hidden = { visibility: loading ? ('none' as const) : ('visible' as const) }
  const colours = ([1, 2, 3, 4, 5] as const).flatMap((level) => [level, perill[level]])
  const levelOf: ExpressionSpecification =
    rated.length === 0
      ? ['literal', 0]
      : ([
          'match',
          id,
          ...rated.flatMap((region) => [region, levels.get(region) as number]),
          0,
        ] as unknown as ExpressionSpecification)

  /** Ground painted by its level, the highest chequered too, and hatched where it has none. */
  const ground = (
    [fill, chequered, none]: readonly [string, string, string],
    from: { source: string; 'source-layer'?: string },
    filter: (of: ExpressionSpecification) => FilterSpecification,
  ): LayerSpecification[] => [
    {
      id: fill,
      type: 'fill',
      ...from,
      filter: filter(among(rated)),
      paint: {
        'fill-color': ['match', levelOf, ...colours, 'transparent'] as unknown as string,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.66, 11, 0.45],
      },
    },
    {
      id: chequered,
      type: 'fill',
      ...from,
      filter: filter(among(veryHigh)),
      paint: { 'fill-pattern': VERY_HIGH_IMAGE, 'fill-opacity': 0.8 },
    },
    {
      id: none,
      type: 'fill',
      ...from,
      filter: filter(['!', among(rated)]),
      layout: hidden,
      paint: { 'fill-pattern': HATCH_IMAGE },
    },
  ]

  return [
    {
      id: BULLETIN_OTHER,
      type: 'fill',
      ...source,
      filter: ['all', inForce(day), isSecond],
      // Without the ratings, a tap would open this service's card as if it were the painted one.
      layout: hidden,
      paint: { 'fill-opacity': 0 },
    },
    ...ground([BULLETIN_FILL, 'ubac-bulletin-very-high', BULLETIN_NONE], source, shown),
    // No tap finds these: where there is a region to open, it is that of the layer first above.
    ...ground(BULLETIN_GAPS, { source: BULLETIN_GAPS_SOURCE }, (rated) => rated),
    {
      id: 'ubac-bulletin-line',
      type: 'line',
      ...source,
      filter: shown(),
      paint: { 'line-color': grafit[950], 'line-width': 1.25, 'line-opacity': 0.8 },
    },
    {
      id: 'ubac-bulletin-number',
      type: 'symbol',
      ...source,
      filter: shown(among(rated)),
      layout: {
        'text-field': ['to-string', levelOf],
        'text-font': [NAME_FONT_BOLD],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 13, 10, 20],
        'text-padding': 6,
      },
      // A dark halo reads on all five colours.
      paint: {
        'text-color': grafit[50],
        'text-halo-color': grafit[950],
        'text-halo-width': 1.5,
      },
    },
    {
      id: 'ubac-bulletin-missing',
      type: 'symbol',
      ...source,
      minzoom: 7.5,
      filter: shown(['!', among(rated)]),
      layout: { ...hidden, 'text-field': 'No bulletin', 'text-font': [NAME_FONT], 'text-size': 13 },
      paint: {
        'text-color': grafit[200],
        'text-halo-color': grafit[950],
        'text-halo-width': 1.5,
      },
    },
  ]
}

const rgba = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

function pattern(size: number, colour: (x: number, y: number) => [string, number] | undefined) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const found = colour(x, y)
      if (found) data.set([...rgba(found[0]), found[1]], (y * size + x) * 4)
    }
  }
  return { width: size, height: size, data }
}

/** The two fill patterns, drawn here so that their colours come from the tokens. */
export const bulletinImages = () => ({
  [HATCH_IMAGE]: pattern(16, (x, y) =>
    (x + y) % 16 < 3 ? [grafit[200], 190] : (x + y) % 16 < 6 ? [grafit[950], 110] : undefined,
  ),
  [VERY_HIGH_IMAGE]: pattern(16, (x, y) => (x < 8 !== y < 8 ? [perill.negre, 255] : undefined)),
})
