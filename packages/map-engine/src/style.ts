import { grafit } from '@ubac/design-tokens'
import type { StyleSpecification } from 'maplibre-gl'
import { SLOPE_SOURCE, slopeLayer, slopeSource } from './layers/slope-layer'
import { type DemSourceOptions, demSource } from './sources'

export const TERRAIN_SOURCE = 'ubac-dem'
export const HILLSHADE_SOURCE = 'ubac-dem-hillshade'

export interface StyleOptions {
  dem?: DemSourceOptions
  /** Vertical exaggeration of the 3D terrain. 1 = true scale. */
  exaggeration?: number
}

/**
 * Base style: night background, brand hillshade and 3D terrain.
 * Hillshade and terrain use separate sources, as MapLibre recommends, to avoid
 * resolution artefacts.
 */
export function baseStyle(options: StyleOptions = {}): StyleSpecification {
  return {
    version: 8,
    projection: { type: 'mercator' },
    sources: {
      [TERRAIN_SOURCE]: demSource(options.dem),
      [HILLSHADE_SOURCE]: demSource(options.dem),
      [SLOPE_SOURCE]: slopeSource(),
    },
    terrain: { source: TERRAIN_SOURCE, exaggeration: options.exaggeration ?? 1.3 },
    sky: {
      'sky-color': grafit[900],
      'horizon-color': grafit[800],
      'fog-color': grafit[950],
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.4,
      'fog-ground-blend': 0.6,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': grafit[950] } },
      {
        id: 'hillshade',
        type: 'hillshade',
        source: HILLSHADE_SOURCE,
        paint: {
          'hillshade-method': 'multidirectional',
          'hillshade-highlight-color': grafit[100],
          'hillshade-shadow-color': grafit[950],
          'hillshade-accent-color': grafit[800],
          'hillshade-exaggeration': 0.7,
        },
      },
      slopeLayer(),
    ],
  }
}
