import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fontsUsed } from './labels/fonts'
import { BASEMAP_SOURCE, MUNTANYA_SOURCES } from './labels/sources'
import { SLOPE_SOURCE } from './layers/slope-layer'
import { baseStyle, GLYPHS_URL, HILLSHADE_SOURCE, sharpRelief, TERRAIN_SOURCE } from './style'

/** The folder `apps/web/public/glyphs`, which the app serves at `/glyphs/`. */
const GLYPHS_DIR = new URL('../../../apps/web/public/glyphs/', import.meta.url)
const RANGES = ['0-255', '256-511']

describe('baseStyle', () => {
  it('uses separate DEM sources for terrain and hillshade', () => {
    const style = baseStyle()
    expect(style.terrain?.source).toBe(TERRAIN_SOURCE)
    expect(Object.keys(style.sources)).toEqual([
      TERRAIN_SOURCE,
      HILLSHADE_SOURCE,
      SLOPE_SOURCE,
      BASEMAP_SOURCE,
      ...Object.values(MUNTANYA_SOURCES),
    ])
  })

  it('credits the elevation data', () => {
    const src = baseStyle().sources[TERRAIN_SOURCE] as { attribution?: string }
    expect(src.attribution).toContain('Mapterhorn')
  })

  it('reads the relief up to z15 for terrain and hillshade', () => {
    const { sources } = baseStyle()
    for (const id of [TERRAIN_SOURCE, HILLSHADE_SOURCE]) {
      expect(sources[id]).toMatchObject({ tiles: ['ubac-relief://{z}/{x}/{y}'], maxzoom: 15 })
    }
  })

  it('shades with the standard method, so shadowed slopes do not turn black (#153)', () => {
    const layer = baseStyle().layers.find((l) => l.id === 'hillshade')
    expect(layer?.paint).toMatchObject({
      'hillshade-method': 'standard',
      'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, 0.9, 9, 0.55],
    })
  })

  it('lights the ground from the same side however the map is turned', () => {
    const layer = baseStyle().layers.find((l) => l.id === 'hillshade')
    expect(layer?.paint).toMatchObject({ 'hillshade-illumination-anchor': 'map' })
  })

  it('shades the finer layer just as strongly, so the swap changes no brightness', () => {
    const { layers } = baseStyle({ sharpRelief: true })
    const paint = (id: string) => layers.find((l) => l.id === id)?.paint
    expect(paint('hillshade-sharp')).toEqual(paint('hillshade'))
  })

  it('draws the labels above the slope layer', () => {
    const ids = baseStyle().layers.map((l) => l.id)
    expect(ids.indexOf('slope')).toBeGreaterThan(ids.indexOf('hillshade'))
    expect(ids.indexOf('peak-label-pyrenees')).toBeGreaterThan(ids.indexOf('slope'))
    expect(ids.at(-1)).toBe('peak-label-alps')
  })

  it('reads the label archives from the base URL it is given', () => {
    const style = baseStyle({ labels: { baseUrl: 'https://cdn.example/labels/' } })
    expect((style.sources[BASEMAP_SOURCE] as { url?: string }).url).toBe(
      'pmtiles://https://cdn.example/labels/basemap.pmtiles',
    )
  })
})

describe('glyphs', () => {
  it('points at the committed folder, which the app serves at /glyphs/', () => {
    expect(baseStyle().glyphs).toBe(GLYPHS_URL)
    expect(GLYPHS_URL).toBe('/glyphs/{fontstack}/{range}.pbf')
    expect(existsSync(GLYPHS_DIR)).toBe(true)
  })

  it('holds the ranges 0-255 and 256-511 of every font the layers write in', () => {
    const fonts = fontsUsed(baseStyle().layers)
    expect(fonts.length).toBeGreaterThan(0)
    for (const font of fonts) {
      for (const range of RANGES) {
        const file = new URL(`${font}/${range}.pbf`, GLYPHS_DIR)
        expect(existsSync(file), `${font}/${range}.pbf`).toBe(true)
      }
    }
  })
})

describe('sharp hillshade', () => {
  const tileSize = (style: ReturnType<typeof baseStyle>, source: string) =>
    (style.sources[source] as { tileSize: number }).tileSize

  it('adds a finer twin of the hillshade, hidden, and leaves the rest as it was', () => {
    const style = baseStyle({ sharpRelief: true })
    expect(tileSize(style, 'ubac-dem-sharp')).toBe(256)
    expect(tileSize(style, HILLSHADE_SOURCE)).toBe(512)
    expect(tileSize(style, TERRAIN_SOURCE)).toBe(512)
    const twin = style.layers.find((l) => l.id === 'hillshade-sharp')
    expect(twin?.layout?.visibility).toBe('none')
    expect(baseStyle().layers.some((l) => l.id === 'hillshade-sharp')).toBe(false)
    expect(baseStyle().sources['ubac-dem-sharp']).toBeUndefined()
  })

  it('is for dense screens that are not phones', () => {
    const desktop = { pixelRatio: 1.5, coarse: false, narrow: false }
    expect(sharpRelief(desktop)).toBe(true)
    expect(sharpRelief({ ...desktop, pixelRatio: 1 })).toBe(false)
    expect(sharpRelief({ ...desktop, coarse: true })).toBe(false)
    expect(sharpRelief({ ...desktop, narrow: true })).toBe(false)
  })
})
