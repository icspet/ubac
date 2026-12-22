import { grafit } from '@ubac/design-tokens'
import type { StyleSpecification } from 'maplibre-gl'
import { labelLayers } from './labels/label-layers'
import { labelSources } from './labels/sources'
import { elevationLayer } from './layers/elevation-layer'
import { SLOPE_SOURCE, slopeLayer, slopeSource } from './layers/slope-layer'
import { type DemSourceOptions, demSource } from './sources'

export const TERRAIN_SOURCE = 'ubac-dem'
/** Vertical exaggeration of the 3D terrain. 1 = true scale. */
export const TERRAIN_EXAGGERATION = 1.3
export const HILLSHADE_SOURCE = 'ubac-dem-hillshade'

/**
 * Where MapLibre reads the glyph ranges of the label fonts: `apps/web/public/glyphs/`, served at
 * `/glyphs/` (see the README next to the files). Each font stack is a folder.
 */
export const GLYPHS_URL = '/glyphs/{fontstack}/{range}.pbf'

export interface StyleOptions {
  dem?: DemSourceOptions
  /** Vertical exaggeration of the 3D terrain. 1 = true scale. */
  exaggeration?: number
  labels?: {
    /** Folder URL of the label archives. Unset or empty: `/basemap-data/`. */
    baseUrl?: string | undefined
  }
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
    glyphs: GLYPHS_URL,
    sources: {
      [TERRAIN_SOURCE]: demSource(options.dem),
      [HILLSHADE_SOURCE]: demSource(options.dem),
      [SLOPE_SOURCE]: slopeSource(),
      ...labelSources(options.labels?.baseUrl),
    },
    terrain: { source: TERRAIN_SOURCE, exaggeration: options.exaggeration ?? TERRAIN_EXAGGERATION },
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
      // Under the hillshade, so the relief reads on the elevation colours. It shares the source.
      elevationLayer(HILLSHADE_SOURCE),
      {
        id: 'hillshade',
        type: 'hillshade',
        source: HILLSHADE_SOURCE,
        paint: {
          // Not `multidirectional`: it painted most shadowed terrain black from z9 up (#153).
          'hillshade-method': 'standard',
          'hillshade-highlight-color': grafit[100],
          'hillshade-shadow-color': grafit[950],
          'hillshade-accent-color': grafit[800],
          // Stronger from far away, where the ranges would otherwise fade into the background.
          'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, 0.9, 9, 0.38],
        },
      },
      slopeLayer(),
      // Lines, names and peaks sit above the slope, so the slope reads below them.
      ...labelLayers(),
    ],
  }
}
