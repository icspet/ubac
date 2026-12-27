import { grafit } from '@ubac/design-tokens'
import type {
  HillshadeLayerSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import { glacierLayer } from './glacier/layer'
import { labelLayers } from './labels/label-layers'
import { labelSources, MUNTANYA_REGIONS } from './labels/sources'
import { elevationLayer } from './layers/elevation-layer'
import { SLOPE_SOURCE, slopeLayer, slopeSource } from './layers/slope-layer'
import { HILLSHADE_LAYER, SHARP_LAYER } from './relief/sharp-relief'
import { demSource } from './sources'

export const TERRAIN_SOURCE = 'ubac-dem'
/** Vertical exaggeration of the 3D terrain. 1 = true scale. */
export const TERRAIN_EXAGGERATION = 1.3
export const HILLSHADE_SOURCE = 'ubac-dem-hillshade'
/** The finer elevation of the sharp shading, which nothing else reads. */
export const SHARP_SOURCE = 'ubac-dem-sharp'

/**
 * Where MapLibre reads the glyph ranges of the label fonts: `apps/web/public/glyphs/`, served at
 * `/glyphs/` (see the README next to the files). Each font stack is a folder.
 */
export const GLYPHS_URL = '/glyphs/{fontstack}/{range}.pbf'

export interface StyleOptions {
  /** Vertical exaggeration of the 3D terrain. 1 = true scale. */
  exaggeration?: number
  /**
   * Adds the shading one zoom level finer (see `sharpRelief`), hidden until `followSharpRelief`
   * shows it. The 3D shape stays as it is.
   */
  sharpRelief?: boolean
  labels?: {
    /** Folder URL of the label archives. Unset or empty: `/basemap-data/`. */
    baseUrl?: string | undefined
  }
}

/** The hillshade, and for a sharp screen its finer twin, hidden at the start. */
function shadings(sharp: boolean): LayerSpecification[] {
  const shading: HillshadeLayerSpecification = {
    id: HILLSHADE_LAYER,
    type: 'hillshade',
    source: HILLSHADE_SOURCE,
    paint: {
      // Not `multidirectional`: it painted most shadowed terrain black from z9 up (#153).
      'hillshade-method': 'standard',
      // From the north-west of the ground, not of the screen: a face keeps its shade as the map turns.
      'hillshade-illumination-anchor': 'map',
      'hillshade-highlight-color': grafit[100],
      'hillshade-shadow-color': grafit[950],
      'hillshade-accent-color': grafit[800],
      // Stronger from far away, where the ranges would otherwise fade into the background.
      'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, 0.9, 9, 0.55],
    },
  }
  if (!sharp) return [shading]
  return [
    shading,
    { ...shading, id: SHARP_LAYER, source: SHARP_SOURCE, layout: { visibility: 'none' } },
  ]
}

/**
 * A screen with more than one pixel per CSS pixel shows the finer shading. Phones keep the coarse
 * one until its cost has been measured on a real one (spec 009).
 */
export function sharpRelief(screen: { pixelRatio: number; coarse: boolean; narrow: boolean }) {
  return screen.pixelRatio > 1 && !screen.coarse && !screen.narrow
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
      [TERRAIN_SOURCE]: demSource(),
      [HILLSHADE_SOURCE]: demSource(),
      ...(options.sharpRelief && { [SHARP_SOURCE]: { ...demSource(), tileSize: 256 } }),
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
      ...shadings(options.sharpRelief ?? false),
      // Under the slope and everything a view paints, so that the hatch changes none of it.
      ...MUNTANYA_REGIONS.map(glacierLayer),
      slopeLayer(),
      // Lines, names and peaks sit above the slope, so the slope reads below them.
      ...labelLayers(),
    ],
  }
}
