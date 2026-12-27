import { blau, grafit, risc } from '@ubac/design-tokens'
import type { LayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { fontsUsed, LABEL_FONTS, NAME_FONT_ITALIC } from './fonts'
import { isMissingLabelArchive, labelLayers, PEAK_LAYERS, PLACE_LAYERS } from './label-layers'
import { pisteGradeLayerIds } from './piste-grades'
import {
  BASEMAP_ATTRIBUTION,
  BASEMAP_SOURCE,
  basemapSource,
  labelSources,
  MUNTANYA_ATTRIBUTION,
  MUNTANYA_REGIONS,
  MUNTANYA_SOURCES,
  mountainLayerId,
  muntanyaSource,
} from './sources'
import { MOUNTAIN_MIN_ZOOM, PEAK_MIN_ZOOM, PLACE_MIN_ZOOM } from './zoom-bands'

const layers = labelLayers()
const byId = (id: string) => {
  const layer = layers.find((l) => l.id === id)
  if (!layer) throw new Error(`no layer ${id}`)
  return layer
}
const get = (layer: LayerSpecification, group: 'paint' | 'layout', key: string): unknown =>
  (layer as { paint?: Record<string, unknown>; layout?: Record<string, unknown> })[group]?.[key]

/** Every value of a `*-color` property, from paint and layout, as [layer, property, value]. */
function colours() {
  const found: [string, string, unknown][] = []
  for (const layer of layers) {
    for (const group of ['paint', 'layout'] as const) {
      const props = (layer as { paint?: object; layout?: object })[group] ?? {}
      for (const [key, value] of Object.entries(props)) {
        if (key.endsWith('-color')) found.push([layer.id, key, value])
      }
    }
  }
  return found
}

/** The graded pistes, the one approved exception: grade colours, and a wider casing (FR-022). */
const GRADE_LAYERS = new Set(pisteGradeLayerIds())

/** The red, green and blue of a `#rrggbb` or `rgba(r, g, b, a)` colour. */
function rgb(value: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)
  if (hex?.[1]) return hex[1].toLowerCase()
  const fn = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(value)
  if (!fn) throw new Error(`not a colour of the tokens: ${value}`)
  return [fn[1], fn[2], fn[3]].map((c) => Number(c).toString(16).padStart(2, '0')).join('')
}

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('label layers: colours (SC-012)', () => {
  const tokens = new Set(
    [...Object.values(grafit), ...Object.values(blau)].map((c) => c.slice(1).toLowerCase()),
  )
  const warm = new Set(Object.values(risc).map((c) => c.slice(1).toLowerCase()))

  it('paint every colour with a brand token and never with a risc token', () => {
    const all = colours().filter(([layer]) => !GRADE_LAYERS.has(layer))
    expect(all.length).toBeGreaterThan(5)
    for (const [layer, key, value] of all) {
      expect(typeof value, `${layer} ${key}`).toBe('string')
      const hex = rgb(value as string)
      expect(warm.has(hex), `${layer} ${key} is a risc colour`).toBe(false)
      expect(tokens.has(hex), `${layer} ${key} ${value} is not a token`).toBe(true)
    }
  })

  it('keeps the text and its halo at 4.5:1 or more (SC-007)', () => {
    const peak = byId(PEAK_LAYERS.pyrenees)
    const text = rgb(get(peak, 'paint', 'text-color') as string)
    const halo = rgb(get(peak, 'paint', 'text-halo-color') as string)
    expect(contrast(text, halo)).toBeGreaterThanOrEqual(4.5)
  })

  it('writes the peak name and elevation in the same light tone (decision 13)', () => {
    expect(rgb(get(byId(PEAK_LAYERS.pyrenees), 'paint', 'text-color') as string)).toBe(
      grafit[50].slice(1).toLowerCase(),
    )
  })
})

describe('label layers: structure', () => {
  it('uses only the label sources', () => {
    for (const layer of layers) {
      expect([BASEMAP_SOURCE, ...Object.values(MUNTANYA_SOURCES)]).toContain(
        (layer as { source: string }).source,
      )
    }
  })

  it('has unique ids', () => {
    const ids = layers.map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('draws lines and water first, then places, then peaks', () => {
    const order = layers.map((l) => l.type)
    const firstSymbol = order.indexOf('symbol')
    expect(order.slice(0, firstSymbol).every((t) => t === 'line' || t === 'fill')).toBe(true)
    expect(order.slice(firstSymbol).every((t) => t === 'symbol')).toBe(true)
    expect(layers.slice(-2).map((l) => l.id)).toEqual(Object.values(PEAK_LAYERS))
  })

  it('shows towns and villages from the zooms of the bands', () => {
    for (const [kind, id] of Object.entries(PLACE_LAYERS)) {
      expect(byId(id).minzoom).toBe(PLACE_MIN_ZOOM[kind as keyof typeof PLACE_MIN_ZOOM])
    }
  })

  const filterText = (id: string) => {
    const layer = byId(id)
    return JSON.stringify('filter' in layer ? layer.filter : undefined)
  }

  it('hides far place names in a pitched view, never peaks (T013)', () => {
    for (const id of Object.values(PLACE_LAYERS)) {
      expect(filterText(id)).toContain('distance-from-camera')
    }
    for (const id of Object.values(PEAK_LAYERS)) {
      expect(filterText(id)).not.toContain('distance-from-camera')
    }
  })

  it('keeps big cities alone below z7 and big villages alone below z11 in a flat view', () => {
    expect(filterText(PLACE_LAYERS.city)).toContain('"min_zoom"')
    const village = filterText(PLACE_LAYERS.village)
    expect(village).toContain('"population_rank"')
    expect(village).toContain('["pitch"]')
  })

  it('draws lines thin and tracks dashed (FR-007)', () => {
    const tracks = byId('basemap-tracks')
    expect(get(tracks, 'paint', 'line-dasharray')).toBeDefined()
    for (const layer of layers.filter((l) => l.type === 'line' && !GRADE_LAYERS.has(l.id))) {
      // ['interpolate', ['linear'], ['zoom'], zoom, width, zoom, width, ...]: the widths are the
      // values after each zoom stop.
      const stops = (get(layer, 'paint', 'line-width') as unknown[]).slice(3)
      const widths = stops.filter((_, i) => i % 2 === 1) as number[]
      expect(widths.length, layer.id).toBeGreaterThan(0)
      expect(Math.max(...widths), layer.id).toBeLessThanOrEqual(2.5)
    }
  })
})

describe.each(MUNTANYA_REGIONS)('peak layer of %s (T009)', (region) => {
  const peak = byId(PEAK_LAYERS[region])

  it('reads the peak layer of its own archive, from z9 and not before', () => {
    expect((peak as { source: string }).source).toBe(MUNTANYA_SOURCES[region])
    expect((peak as { 'source-layer': string })['source-layer']).toBe('peak')
    expect(peak.minzoom).toBe(PEAK_MIN_ZOOM.top)
  })

  it('keeps the label upright to the screen at any pitch and bearing (FR-002, SC-007)', () => {
    expect(get(peak, 'layout', 'text-pitch-alignment')).toBe('viewport')
    expect(get(peak, 'layout', 'text-rotation-alignment')).toBe('viewport')
    expect(get(peak, 'layout', 'icon-pitch-alignment')).toBe('viewport')
    expect(get(peak, 'layout', 'icon-rotation-alignment')).toBe('viewport')
  })

  it('always puts the name under the triangle: a label that does not fit is dropped (decision 15)', () => {
    expect(get(peak, 'layout', 'text-anchor')).toBe('top')
    // It costs time on every frame, even with a single anchor.
    expect(get(peak, 'layout', 'text-variable-anchor')).toBeUndefined()
    expect(get(peak, 'layout', 'icon-image')).toBe('ubac-peak')
  })

  it('ranks by the sort key and drops the label that does not fit', () => {
    expect(get(peak, 'layout', 'symbol-sort-key')).toBeDefined()
    expect(get(peak, 'layout', 'text-optional')).not.toBe(true)
    expect(get(peak, 'layout', 'icon-allow-overlap')).not.toBe(true)
    expect(get(peak, 'layout', 'text-allow-overlap')).not.toBe(true)
  })

  it('never writes smaller than 13 px', () => {
    const size = JSON.stringify(get(peak, 'layout', 'text-size'))
    const sizes = (size.match(/\d+(\.\d+)?/g) ?? []).map(Number)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13)
  })

  it('only needs a name', () => {
    expect(JSON.stringify((peak as { filter?: unknown }).filter)).toContain('name')
  })
})

const POINT_CLASSES = [
  ['range', 'range'],
  ['glacier', 'glacier'],
  ['ski-area', 'ski_area'],
  ['alpine-hut', 'hut'],
  ['wilderness-hut', 'hut'],
  ['hamlet', 'place'],
  ['locality', 'place'],
  ['pass', 'pass'],
] as const

describe.each(MUNTANYA_REGIONS)('other mountain labels of %s (T010)', (region) => {
  const layer = (cls: (typeof POINT_CLASSES)[number][0]) => byId(mountainLayerId(cls, region))
  const filterOf = (cls: (typeof POINT_CLASSES)[number][0]) =>
    JSON.stringify((layer(cls) as { filter?: unknown }).filter)

  it.each(POINT_CLASSES)(
    'reads %s from the %s layer of the archive of the region',
    (cls, sourceLayer) => {
      const l = layer(cls)
      expect((l as { source: string }).source).toBe(MUNTANYA_SOURCES[region])
      expect((l as { 'source-layer': string })['source-layer']).toBe(sourceLayer)
      expect(l.minzoom).toBe(MOUNTAIN_MIN_ZOOM[cls])
    },
  )

  it('starts each class at the zoom of its band (FR-004)', () => {
    expect(Object.fromEntries(POINT_CLASSES.map(([cls]) => [cls, layer(cls).minzoom]))).toEqual({
      range: 9,
      glacier: 11,
      'ski-area': 11,
      'alpine-hut': 11,
      'wilderness-hut': 12,
      hamlet: PLACE_MIN_ZOOM.hamlet,
      locality: PLACE_MIN_ZOOM.locality,
      pass: 13,
    })
  })

  it('writes glacier names in Next Italic and nothing else in italic', () => {
    expect(get(layer('glacier'), 'layout', 'text-font')).toEqual([NAME_FONT_ITALIC])
    for (const [cls] of POINT_CLASSES.filter(([c]) => c !== 'glacier')) {
      expect(get(layer(cls), 'layout', 'text-font'), cls).not.toEqual([NAME_FONT_ITALIC])
    }
  })

  it('tells the two kinds of hut and the two kinds of place apart by their tag', () => {
    expect(filterOf('alpine-hut')).toContain('alpine_hut')
    expect(filterOf('wilderness-hut')).toContain('wilderness_hut')
    expect(filterOf('hamlet')).toContain('hamlet')
    expect(filterOf('locality')).toContain('locality')
  })

  it('writes the name only: no type word, no state, no advice (FR-008)', () => {
    for (const [cls] of POINT_CLASSES) {
      expect(get(layer(cls), 'layout', 'text-field'), cls).toEqual(['get', 'name'])
    }
  })

  it('drops the name that does not fit and never writes smaller than 13 px', () => {
    for (const [cls] of POINT_CLASSES) {
      expect(get(layer(cls), 'layout', 'text-allow-overlap'), cls).not.toBe(true)
      const size = JSON.stringify(get(layer(cls), 'layout', 'text-size'))
      const sizes = (size.match(/\d+(\.\d+)?/g) ?? []).map(Number)
      expect(Math.min(...sizes), cls).toBeGreaterThanOrEqual(13)
    }
  })

  it('ranks huts and passes by elevation first, the highest winning', () => {
    for (const cls of ['alpine-hut', 'wilderness-hut', 'pass'] as const) {
      expect(JSON.stringify(get(layer(cls), 'layout', 'symbol-sort-key')), cls).toContain('ele')
    }
  })

  it('keeps the peaks on top, so a peak wins a collision with these names', () => {
    const ids = layers.map((l) => l.id)
    const peak = ids.indexOf(PEAK_LAYERS[region])
    for (const [cls] of POINT_CLASSES) expect(ids.indexOf(layer(cls).id)).toBeLessThan(peak)
  })
})

describe('regions', () => {
  /** A layer without the two things that name its region: the id and the source. */
  const sameButRegion = (layer: LayerSpecification) => {
    const { id: _id, source: _source, ...rest } = layer as LayerSpecification & { source: string }
    return rest
  }

  it('styles the Alps layers exactly as the Pyrenees ones, apart from id and source', () => {
    const pyrenees = layers.filter(
      (l) => l.id.startsWith('mountain-') && l.id.endsWith('-pyrenees'),
    )
    expect(pyrenees.length).toBeGreaterThan(10)
    for (const layer of pyrenees) {
      const alps = byId(layer.id.replace(/-pyrenees$/, '-alps'))
      expect(sameButRegion(alps), layer.id).toEqual(sameButRegion(layer))
      expect((alps as { source: string }).source).toBe(MUNTANYA_SOURCES.alps)
    }
  })

  it('does the same for the peak layers', () => {
    expect(sameButRegion(byId(PEAK_LAYERS.alps))).toEqual(sameButRegion(byId(PEAK_LAYERS.pyrenees)))
  })

  it('has a layer in every region for every mountain class', () => {
    const ids = layers.map((l) => l.id).filter((id) => id.startsWith('mountain-'))
    for (const id of ids.filter((i) => i.endsWith('-pyrenees'))) {
      expect(ids).toContain(id.replace(/-pyrenees$/, '-alps'))
    }
    expect(ids.length % MUNTANYA_REGIONS.length).toBe(0)
  })
})

describe('fonts', () => {
  it('uses only the fonts the glyph folder is built for', () => {
    const used = fontsUsed(layers)
    expect(used.length).toBeGreaterThan(0)
    for (const font of used) expect(LABEL_FONTS).toContain(font)
  })

  it('writes the elevation in the mono font', () => {
    expect(fontsUsed([byId(PEAK_LAYERS.pyrenees)])).toContain('Atkinson Hyperlegible Mono Medium')
  })
})

describe('label sources', () => {
  it('reads the two archives from the base URL, with or without a trailing slash', () => {
    expect(basemapSource('/basemap-data/')).toMatchObject({
      type: 'vector',
      url: 'pmtiles:///basemap-data/basemap.pmtiles',
    })
    expect(muntanyaSource('alps', 'https://cdn.example/labels')).toMatchObject({
      url: 'pmtiles://https://cdn.example/labels/ubac-muntanya-alps.pmtiles',
    })
  })

  it('defaults to /basemap-data/ when the base URL is unset or empty', () => {
    expect(basemapSource(undefined)).toMatchObject({
      url: 'pmtiles:///basemap-data/basemap.pmtiles',
    })
    expect(basemapSource('')).toMatchObject({ url: 'pmtiles:///basemap-data/basemap.pmtiles' })
  })

  it('credits OpenStreetMap with the copyright link, and Protomaps (FR-010)', () => {
    expect(BASEMAP_ATTRIBUTION).toContain('https://www.openstreetmap.org/copyright')
    expect(BASEMAP_ATTRIBUTION).toContain('© OpenStreetMap contributors')
    expect(BASEMAP_ATTRIBUTION).toContain('Protomaps')
    expect(muntanyaSource('pyrenees').attribution).toBe(MUNTANYA_ATTRIBUTION)
    // MapLibre drops an attribution that is part of another, so OpenStreetMap shows once.
    expect(BASEMAP_ATTRIBUTION).toContain(MUNTANYA_ATTRIBUTION)
  })

  it('holds both sources', () => {
    expect(Object.keys(labelSources())).toEqual([
      BASEMAP_SOURCE,
      ...Object.values(MUNTANYA_SOURCES),
    ])
  })
})

describe('isMissingLabelArchive (FR-011)', () => {
  const missing = new Error('Bad response code: 404')

  it('matches the 404 of a label source, and nothing else', () => {
    expect(isMissingLabelArchive({ sourceId: BASEMAP_SOURCE, error: missing })).toBe(true)
    for (const id of Object.values(MUNTANYA_SOURCES)) {
      expect(isMissingLabelArchive({ sourceId: id, error: missing })).toBe(true)
    }
  })

  it('lets a server error, a network failure and a corrupt archive through', () => {
    for (const message of [
      'Bad response code: 503',
      'Bad response code: 500',
      'Failed to fetch',
      'Wrong magic number for PMTiles archive',
    ]) {
      const error = new Error(message)
      expect(isMissingLabelArchive({ sourceId: BASEMAP_SOURCE, error }), message).toBe(false)
    }
  })

  it('ignores the 404 of other sources and events with no error', () => {
    expect(isMissingLabelArchive({ sourceId: 'ubac-slope', error: missing })).toBe(false)
    expect(isMissingLabelArchive({ error: missing })).toBe(false)
    expect(isMissingLabelArchive({ sourceId: BASEMAP_SOURCE })).toBe(false)
  })
})
