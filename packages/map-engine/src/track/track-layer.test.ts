import { blau, grafit, risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { baseStyle } from '../style'
import {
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

describe('track layers', () => {
  it('goes above the slope and below every label, casing first', () => {
    const ids = baseStyle().layers.map((l) => l.id)
    const at = ids.indexOf(trackBeforeId(ids) ?? '')
    expect(at).toBeGreaterThan(ids.indexOf('slope'))
    const after = [...ids.slice(0, at), ...trackLayers().map((l) => l.id), ...ids.slice(at)]
    const [casing, line, ends] = trackLayers().map((l) => after.indexOf(l.id))
    expect(casing).toBeGreaterThan(after.indexOf('slope'))
    expect(line).toBeGreaterThan(casing ?? 0)
    expect(ends).toBeGreaterThan(line ?? 0)
    for (const layer of baseStyle().layers) {
      if (layer.type === 'symbol') expect(after.indexOf(layer.id)).toBeGreaterThan(ends ?? 0)
    }
  })

  it('draws a dark casing under a blue line, from the tokens', () => {
    const [casing, line] = trackLayers()
    expect(casing?.paint).toMatchObject({ 'line-color': grafit[950] })
    expect(line?.paint).toMatchObject({ 'line-color': blau[400] })
    expect((casing?.paint as { 'line-width': number })['line-width']).toBeGreaterThan(
      (line?.paint as { 'line-width': number })['line-width'],
    )
  })

  it('uses only neutral and blue tokens: nothing warm and nothing green', () => {
    const allowed = new Set<string>([...Object.values(grafit), ...Object.values(blau)])
    const text =
      JSON.stringify(trackLayers()) + trackEndIconSvg('start') + trackEndIconSvg('end')
    const used = text.match(/#[0-9a-f]{6}/gi) ?? []
    expect(used.length).toBeGreaterThan(0)
    for (const colour of used) expect(allowed).toContain(colour)
    for (const warm of Object.values(risc)) expect(text).not.toContain(warm)
  })

  it('tells the start from the end by shape, not only by colour', () => {
    expect(trackEndIconSvg('start')).toContain('<circle')
    expect(trackEndIconSvg('end')).toContain('<rect')
  })

  it('keeps every segment apart and marks the first and the last point', () => {
    expect(trackData(lines).geometry).toEqual({ type: 'MultiLineString', coordinates: lines })
    expect(trackEnds(lines).features.map((f) => [f.properties, f.geometry.coordinates])).toEqual([
      [{ end: 'start' }, [0.1, 42]],
      [{ end: 'end' }, [0.4, 42.3]],
    ])
  })
})
