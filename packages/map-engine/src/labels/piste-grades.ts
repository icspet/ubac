import { grafit, pista } from '@ubac/design-tokens'
import type { ExpressionSpecification, LineLayerSpecification } from 'maplibre-gl'
import type { MapViewId } from '../views'
import { MUNTANYA_REGIONS, MUNTANYA_SOURCES, type MuntanyaRegion, mountainLayerId } from './sources'
import { MOUNTAIN_MIN_ZOOM } from './zoom-bands'

/**
 * The colour of each `piste:difficulty` of the European resort scale. `expert`, `freeride` and
 * `extreme` are not on it, and their usual orange and yellow are slope colours: they stay grey.
 */
const GRADE_COLOURS = {
  novice: pista.verd,
  easy: pista.blau,
  intermediate: pista.vermell,
  advanced: pista.negre,
} as const

/**
 * A resort piste with a grade of the scale. A `backcountry` one is not prepared by a resort, so a
 * grade on it is not the resort's (constitution I).
 */
const GRADED: ExpressionSpecification = [
  'all',
  ['==', ['get', 'piste:type'], 'downhill'],
  ['!=', ['get', 'piste:grooming'], 'backcountry'],
  ['in', ['get', 'piste:difficulty'], ['literal', Object.keys(GRADE_COLOURS)]],
]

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
 * that says nothing keeps them grey. An archive built without the grade draws none.
 */
export function pisteGradeLayers(region: MuntanyaRegion): LineLayerSpecification[] {
  const base: Omit<LineLayerSpecification, 'id'> = {
    type: 'line',
    source: MUNTANYA_SOURCES[region],
    'source-layer': 'piste',
    minzoom: MOUNTAIN_MIN_ZOOM.piste,
    filter: GRADED,
    layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
  }
  return [
    {
      ...base,
      id: mountainLayerId('grade-casing', region),
      paint: {
        'line-color': CASING,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 3.5, 16, 6],
      },
    },
    {
      ...base,
      id: mountainLayerId('grade', region),
      paint: {
        'line-color': COLOUR,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.8, 16, 3],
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
