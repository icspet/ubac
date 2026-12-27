import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createExpression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { perill } from '@ubac/design-tokens'
import type { LayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { trackBeforeId } from '../track/track-layer'
import { bulletinDay, nextDay, summaryUrl } from './day'
import { BULLETIN_GAPS_SOURCE, BULLETIN_SOURCE, bulletinLayers } from './layers'
import type { DangerLevel } from './read'
import { hasReadableFile, serviceOf } from './services'

const DAY = '2026-12-22'
const levels = new Map<string, DangerLevel>([
  ['ES-CT-RF', 2],
  ['AD-01', 3],
  ['FR-66', 5],
  ['IT-MeteoMont-06-1', 3],
])
const layers = (state = { day: DAY, levels, loading: false }) => bulletinLayers(state)

/** The layers that draw a region with these tile properties. */
function drawn(
  properties: Record<string, string>,
  state = { day: DAY, levels, loading: false },
  source = BULLETIN_SOURCE,
) {
  return layers(state).filter((layer) => {
    if (!('source' in layer) || layer.source !== source) return false
    if (!('filter' in layer) || !layer.filter) return false
    if (layer.layout?.visibility === 'none') return false
    const parsed = createExpression(layer.filter, {
      type: 'boolean',
      'property-type': 'data-driven',
      expression: { parameters: ['zoom', 'feature'] },
    } as never)
    if (parsed.result === 'error') throw new Error(parsed.value[0]?.message)
    return parsed.value.evaluate({ zoom: 8 }, { properties, type: 3 } as never)
  })
}
/** The same for ground between two regions. */
const gap = (properties: Record<string, string>, state?: Parameters<typeof drawn>[1]) =>
  drawn(properties, state, BULLETIN_GAPS_SOURCE)
const ids = (list: { id: string }[]) => list.map((l) => l.id)

describe('bulletin layers', () => {
  it('make a valid style, also with no level at all', () => {
    for (const map of [levels, new Map<string, DangerLevel>()]) {
      const errors = validateStyleMin({
        version: 8,
        glyphs: '/{fontstack}/{range}.pbf',
        sources: {
          [BULLETIN_SOURCE]: { type: 'vector', url: 'pmtiles://x' },
          [BULLETIN_GAPS_SOURCE]: { type: 'geojson', data: '/gaps.geojson' },
        },
        layers: bulletinLayers({ day: DAY, levels: map, loading: false }),
      })
      expect(errors).toEqual([])
    }
    expect(latest).toBeDefined()
  })

  it('paints a rated region and never hatches it', () => {
    expect(ids(drawn({ id: 'ES-CT-RF' }))).toEqual([
      'ubac-bulletin-fill',
      'ubac-bulletin-line',
      'ubac-bulletin-number',
    ])
  })

  // The other rule that matters most (SC-002).
  it('hatches a region without a level, and gives it no colour of the scale', () => {
    const shown = drawn({ id: 'ES-CT-PP' })
    expect(ids(shown)).toEqual([
      'ubac-bulletin-none',
      'ubac-bulletin-line',
      'ubac-bulletin-missing',
    ])
    const paint = JSON.stringify(shown.map((l) => l.paint))
    for (const colour of Object.values(perill)) expect(paint).not.toContain(colour)
  })

  it('hatches the ground between two regions, whatever theirs say, and gives it no colour', () => {
    const none = (list: LayerSpecification[]) => list.map((layer) => layer.paint)
    expect(ids(gap({}))).toEqual(['ubac-bulletin-gap'])
    expect(none(gap({}))).toEqual([drawn({ id: 'ES-CT-PP' })[0]?.paint])
    const loading = { day: DAY, levels: new Map<string, DangerLevel>(), loading: true }
    expect(gap({}, loading)).toEqual([])
  })

  it('paints the ground between two regions by a second service that publishes for it', () => {
    expect(ids(gap({ id: 'IT-MeteoMont-06-1' }))).toEqual(['ubac-bulletin-gap-fill'])
    expect(ids(gap({ id: 'IT-MeteoMont-06-2' }))).toEqual(['ubac-bulletin-gap'])
    const fills = [gap({ id: 'IT-MeteoMont-06-1' }), drawn({ id: 'AD-01' })]
    expect(fills[0]?.[0]?.paint).toEqual(fills[1]?.[0]?.paint)
  })

  it('marks nothing while the ratings load', () => {
    const state = { day: DAY, levels: new Map<string, DangerLevel>(), loading: true }
    expect(ids(drawn({ id: 'ES-CT-RF' }, state))).toEqual(['ubac-bulletin-line'])
    expect(ids(drawn({ id: 'IT-MeteoMont-06-1' }, state))).toEqual([])
  })

  it('writes the number in the brand text font, with a thin halo', () => {
    const number = layers().find((l) => l.id === 'ubac-bulletin-number')
    expect(number?.layout).toMatchObject({ 'text-font': ['Atkinson Hyperlegible Next Bold'] })
    expect(number?.paint).toMatchObject({ 'text-halo-width': 1.5 })
  })

  it('stays under an open line', () => {
    const all = [
      { id: 'slope', type: 'raster' },
      ...layers(),
      { id: 'water', type: 'fill' },
      { id: 'water-name', type: 'symbol' },
    ]
    const map = {
      getLayersOrder: () => all.map((l) => l.id),
      getLayer: (id: string) => all.find((l) => l.id === id),
    }
    expect(trackBeforeId(map)).toBe('water-name')
  })

  it('adds the chequered mark to level 5 only', () => {
    expect(ids(drawn({ id: 'FR-66' }))).toContain('ubac-bulletin-very-high')
    expect(ids(drawn({ id: 'AD-01' }))).not.toContain('ubac-bulletin-very-high')
  })

  it('draws only the shape in force on the day', () => {
    expect(drawn({ id: 'ES-CT-RF', end_date: '2026-11-01' })).toEqual([])
    expect(drawn({ id: 'ES-CT-RF', end_date: DAY })).toEqual([])
    expect(drawn({ id: 'ES-CT-RF', start_date: '2027-01-01' })).toEqual([])
    expect(drawn({ id: 'ES-CT-RF', start_date: DAY })).not.toEqual([])
  })

  it('does not paint ground twice: a second service is only there to be tapped', () => {
    for (const id of ['IT-MeteoMont-06-1', 'IT-25-SO-LI']) {
      expect(ids(drawn({ id }))).toEqual(['ubac-bulletin-other'])
    }
    expect(layers()[0]?.paint).toEqual({ 'fill-opacity': 0 })
    // METEOMONT alone covers the Apennines.
    expect(ids(drawn({ id: 'IT-MeteoMont-09-1' }))).toContain('ubac-bulletin-none')
  })

  it('is the only code that uses the danger colours, with the style of the legend and card', () => {
    const roots = ['../..', '../../../../apps/web/src'].map((p) =>
      fileURLToPath(new URL(p, import.meta.url)),
    )
    const users = roots.flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: 'utf8' })
        .filter((f) => /\.(ts|tsx|css)$/.test(f) && !/test\.ts$|node_modules|fixtures/.test(f))
        .filter((f) => /\bperill\b|--ubac-perill/.test(readFileSync(`${root}/${f}`, 'utf8')))
        .map((f) => f.replaceAll('\\', '/').split('/').at(-1)),
    )
    expect(users.sort()).toEqual(['Avalanche.css', 'layers.ts'])
  })
})

describe('bulletin day and files', () => {
  it('is the day in the Alps and the Pyrenees', () => {
    expect(bulletinDay(new Date('2026-12-21T23:30:00Z'))).toBe('2026-12-22')
    expect(bulletinDay(new Date('2026-06-30T21:30:00Z'))).toBe('2026-06-30')
    expect(nextDay('2026-12-31')).toBe('2027-01-01')
    expect(summaryUrl(DAY)).toContain('/2026-12-22/2026-12-22.ratings.json')
  })

  it('names the service of each region, and leaves the Swiss file alone', () => {
    expect(serviceOf('ES-CT-L-01')).toBe('ES-CT-L')
    // Checked against both services' own files on 22 December 2026.
    expect(serviceOf('ES-CT-L-04')).toBe('ES-CT')
    expect(serviceOf('ES-CT-RF')).toBe('ES-CT')
    expect(serviceOf('IT-32-BZ-01-01')).toBe('IT-32-BZ')
    expect(serviceOf('AT-07-14-02')).toBe('AT-07')
    expect(serviceOf('XX-1')).toBeUndefined()
    expect(hasReadableFile('CH')).toBe(false)
    expect(hasReadableFile('FR')).toBe(true)
  })
})
