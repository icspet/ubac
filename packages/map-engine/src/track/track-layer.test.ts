import { blau, grafit, risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { baseStyle } from '../style'
import {
  dashedTrackData,
  trackBeforeId,
  trackData,
  trackEndIconSvg,
  trackEnds,
  trackLayers,
} from './track-layer'

const lines: [number, number][][] = [
  [
    [0.1, 42],
    [0.2, 42.1],
  ],
  [
    [0.3, 42.2],
    [0.4, 42.3],
  ],
]

const mapWith = (layers: readonly { id: string; type: string }[]) => ({
  getLayersOrder: () => layers.map((l) => l.id),
  getLayer: (id: string) => layers.find((l) => l.id === id),
})

describe('track layers', () => {
  it('stays under the contour figures and the dot of the location', () => {
    const map = mapWith([
      { id: 'slope', type: 'raster' },
      { id: 'basemap-water', type: 'fill' },
      { id: 'ubac-contour-label', type: 'symbol' },
      { id: 'ubac-location-accuracy', type: 'fill' },
      { id: 'peak', type: 'symbol' },
    ])
    expect(trackBeforeId(map)).toBe('ubac-contour-label')
  })

  it('draws the line above the ground and below every label, casing first', () => {
    const { layers } = baseStyle()
    const ids = layers.map((l) => l.id)
    const at = ids.indexOf(trackBeforeId(mapWith(layers)) ?? '')
    expect(at).toBeGreaterThan(ids.indexOf('slope'))
    for (const layer of layers) {
      // Water, roads and lifts over a steep stretch would dim its colour.
      if (layer.type === 'symbol') expect(ids.indexOf(layer.id)).toBeGreaterThanOrEqual(at)
      else expect(ids.indexOf(layer.id)).toBeLessThan(at)
    }
    expect(trackLayers().map((l) => [l.id, l.type])).toEqual([
      ['ubac-track-casing', 'line'],
      ['ubac-track-line', 'line'],
      ['ubac-track-unknown', 'line'],
      ['ubac-track-unknown-dots', 'line'],
      ['ubac-track-steep', 'line'],
      ['ubac-track-straight', 'line'],
      ['ubac-track-ends', 'symbol'],
    ])
  })

  it('draws a dark casing under a blue line, from the tokens', () => {
    const [casing, line] = trackLayers()
    expect(casing?.paint).toMatchObject({ 'line-color': grafit[950] })
    expect(line?.paint).toMatchObject({ 'line-color': blau[400] })
    const width = (layer: typeof line) =>
      (layer?.paint as { 'line-width'?: number } | undefined)?.['line-width'] ?? 0
    expect(width(casing)).toBeGreaterThan(width(line))
  })

  it('keeps the slope colours for the steep stretches: the rest is neutral and blue', () => {
    const allowed = new Set<string>([...Object.values(grafit), ...Object.values(blau)])
    const steep = trackLayers().find(({ id }) => id === 'ubac-track-steep')
    for (const colour of Object.values(risc)) expect(JSON.stringify(steep)).toContain(colour)
    const rest = trackLayers().filter(({ id }) => id !== 'ubac-track-steep')
    const text = JSON.stringify(rest) + trackEndIconSvg('start') + trackEndIconSvg('end')
    const used = text.match(/#[0-9a-f]{6}/gi) ?? []
    expect(used.length).toBeGreaterThan(0)
    for (const colour of used) expect(allowed).toContain(colour)
    for (const warm of Object.values(risc)) expect(text).not.toContain(warm)
  })

  it('tells the start from the end by shape, not only by colour', () => {
    expect(trackEndIconSvg('start')).toContain('<circle')
    expect(trackEndIconSvg('end')).toContain('<rect')
  })

  it('dashes the stretches without a path, told apart by more than colour', () => {
    const data = dashedTrackData({ solid: [lines[0] ?? []], straight: [lines[1] ?? []] })
    expect(data.features.map((f) => f.properties)).toEqual([{}, { straight: true }])
    const straight = trackLayers().find((l) => l.id === 'ubac-track-straight')
    expect(straight?.paint).toHaveProperty('line-dasharray')
  })

  it('keeps every segment apart and marks the first and the last point', () => {
    expect(trackData(lines).geometry).toEqual({ type: 'MultiLineString', coordinates: lines })
    expect(trackEnds(lines).features.map((f) => [f.properties, f.geometry.coordinates])).toEqual([
      [{ end: 'start' }, [0.1, 42]],
      [{ end: 'end' }, [0.4, 42.3]],
    ])
  })
})
