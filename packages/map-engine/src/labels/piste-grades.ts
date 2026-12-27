import { grafit, pista } from '@ubac/design-tokens'
import type { ExpressionSpecification, LineLayerSpecification } from 'maplibre-gl'
import type { MapViewId } from '../views'
import { MUNTANYA_REGIONS, MUNTANYA_SOURCES, type MuntanyaRegion, mountainLayerId } from './sources'
import { MOUNTAIN_MIN_ZOOM } from './zoom-bands'

/**
 * The colour of each `piste:difficulty` of the European resort scale. `expert`, `freeride` and
 * `extreme` are not on it, and their usual orange and yellow are slope colours: they stay grey.
 */
export const GRADE_COLOURS = {
  novice: pista.verd,
  easy: pista.blau,
  intermediate: pista.vermell,
  advanced: pista.negre,
} as const

/**
 * The layer of `ubac-muntanya` with the resort pistes of those grades. A `backcountry` one is left
 * out there: no resort prepares it, so a grade on it is not the resort's (constitution I). Older
 * archives have no such layer.
 */
export const GRADE_SOURCE_LAYER = 'piste_grade'

const COLOUR = [
  'match',
  ['get', 'piste:difficulty'],
  ...Object.entries(GRADE_COLOURS).flat(),
  grafit[300],
] as unknown as ExpressionSpecification

/** Light under the black piste, which the dark map would swallow; dark under the others. */
const CASING: ExpressionSpecification = [
  'match',
  ['get', 'piste:difficulty'],
  'advanced',
  pista.vora,
  grafit[950],
]

/**
 * The graded pistes, solid over their grey dots. Hidden until `setPisteGrades` shows them, so a map
 * that says nothing keeps them grey. They start farther out than the grey ones, so that the far
 * part of a tilted map has them too.
 */
export function pisteGradeLayers(region: MuntanyaRegion): LineLayerSpecification[] {
  const base: Omit<LineLayerSpecification, 'id'> = {
    type: 'line',
    source: MUNTANYA_SOURCES[region],
    'source-layer': GRADE_SOURCE_LAYER,
    minzoom: MOUNTAIN_MIN_ZOOM['piste-grade'],
    layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
  }
  return [
    {
      ...base,
      id: mountainLayerId('grade-casing', region),
      paint: {
        'line-color': CASING,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.4, 13, 4.2, 16, 6.4],
      },
    },
    {
      ...base,
      id: mountainLayerId('grade', region),
      paint: {
        'line-color': COLOUR,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 13, 2.2, 16, 3.2],
      },
    },
  ]
}

export const pisteGradeLayerIds = (): string[] =>
  MUNTANYA_REGIONS.flatMap((region) => pisteGradeLayers(region).map((layer) => layer.id))

/**
 * Red on this map says one thing at a time: the grades show in Relief alone, which paints nothing
 * on the ground, and not while a line is open, whose steep stretches take the slope colours.
 */
export const pisteGradesShown = (view: MapViewId, lineOpen: boolean): boolean =>
  view === 'relief' && !lineOpen

export function setPisteGrades(
  map: {
    setLayoutProperty: (layer: string, name: 'visibility', value: 'visible' | 'none') => unknown
  },
  shown: boolean,
): void {
  for (const id of pisteGradeLayerIds()) {
    map.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none')
  }
}
