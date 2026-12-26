import { grafit } from '@ubac/design-tokens'
import type {
  ExpressionSpecification,
  LineLayerSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import { NAME_FONT } from './fonts'
import { MUNTANYA_SOURCES, type MuntanyaRegion, mountainLayerId } from './sources'
import { MOUNTAIN_MIN_ZOOM } from './zoom-bands'

const LINE_COLOR = grafit[300]
const NAME_COLOR = grafit[200]
const HALO_COLOR = grafit[950]

/** The pistes the style draws. `piste:type=skitour` is not one of them (FR-022, decision 3). */
const DRAWN_PISTES: ExpressionSpecification = [
  'in',
  ['get', 'piste:type'],
  ['literal', ['downhill', 'nordic']],
]

/**
 * Lifts and pistes as thin neutral lines (FR-007). A lift is solid, a piste is dotted. These
 * pistes carry one colour whatever their grade; `piste-grades.ts` lays the grade colours over them
 * where they cannot read as slope data (FR-022).
 */
export function lineLayers(region: MuntanyaRegion): LineLayerSpecification[] {
  const base = { type: 'line', source: MUNTANYA_SOURCES[region] } as const
  return [
    {
      ...base,
      id: mountainLayerId('lift', region),
      'source-layer': 'lift',
      minzoom: MOUNTAIN_MIN_ZOOM.lift,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': LINE_COLOR,
        'line-opacity': 0.8,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.8, 16, 1.4],
      },
    },
    {
      ...base,
      id: mountainLayerId('piste', region),
      'source-layer': 'piste',
      minzoom: MOUNTAIN_MIN_ZOOM.piste,
      filter: DRAWN_PISTES,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': LINE_COLOR,
        'line-opacity': 0.8,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1, 16, 1.6],
        // Round caps turn a near-zero dash into a dot.
        'line-dasharray': [0.1, 2.2],
      },
    },
  ]
}

function nameAlongLine(
  cls: 'valley' | 'lift-name' | 'piste-name',
  region: MuntanyaRegion,
  sourceLayer: string,
  filter: ExpressionSpecification,
): SymbolLayerSpecification {
  return {
    id: mountainLayerId(cls, region),
    type: 'symbol',
    source: MUNTANYA_SOURCES[region],
    'source-layer': sourceLayer,
    minzoom: MOUNTAIN_MIN_ZOOM[cls],
    filter,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 400,
      'text-field': ['get', 'name'],
      'text-font': [NAME_FONT],
      'text-size': 13,
      'text-padding': 4,
      'text-max-angle': 30,
    },
    paint: {
      'text-color': NAME_COLOR,
      'text-halo-color': HALO_COLOR,
      'text-halo-width': 1.5,
      'text-halo-blur': 0.5,
    },
  }
}

/**
 * Names written along the line: valleys from z11, lifts from z13 and pistes from z14 (FR-004,
 * FR-022). The text is the name and nothing else: OSM does not know whether a lift or a piste
 * is open (FR-008).
 */
export function lineNameLayers(region: MuntanyaRegion): SymbolLayerSpecification[] {
  const named: ExpressionSpecification = ['has', 'name']
  return [
    nameAlongLine('valley', region, 'valley', named),
    nameAlongLine('lift-name', region, 'lift', named),
    nameAlongLine('piste-name', region, 'piste', ['all', named, DRAWN_PISTES]),
  ]
}
