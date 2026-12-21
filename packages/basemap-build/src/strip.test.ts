import { describe, expect, it } from 'vitest'
import { labelLayers } from '../../map-engine/src/labels/label-layers'
import { BASEMAP_SOURCE } from '../../map-engine/src/labels/sources'
import { BASEMAP_LAYERS, keepLayers } from './strip'

const text = (s: string) => [...new TextEncoder().encode(s)]

/** One length-delimited field: key, length, bytes. Lengths stay under 128 here. */
const field = (num: number, body: number[]) => [(num << 3) | 2, body.length, ...body]

/** A `Layer` with a name, a version (field 15, varint) and one dummy feature (field 2). */
const layer = (name: string) => field(3, [...field(1, text(name)), 15 << 3, 2, ...field(2, [8, 1])])

describe('keepLayers', () => {
  it('keeps the named layers byte for byte and drops the others', () => {
    const tile = Uint8Array.from([...layer('earth'), ...layer('places'), ...layer('pois')])
    expect([...keepLayers(tile, new Set(['places']))]).toEqual(layer('places'))
  })

  it('keeps the order of the kept layers', () => {
    const tile = Uint8Array.from([...layer('water'), ...layer('landuse'), ...layer('roads')])
    expect([...keepLayers(tile, new Set(['roads', 'water']))]).toEqual([
      ...layer('water'),
      ...layer('roads'),
    ])
  })

  it('gives an empty tile when no layer is kept', () => {
    expect(keepLayers(Uint8Array.from(layer('buildings')), new Set(['places']))).toHaveLength(0)
  })

  it('reads a layer longer than 127 bytes', () => {
    const name = 'x'.repeat(200)
    const body = [10, 200, 1, ...text(name)]
    const tile = Uint8Array.from([26, (body.length & 0x7f) | 0x80, body.length >> 7, ...body])
    expect(keepLayers(tile, new Set([name]))).toEqual(tile)
  })

  it('throws on a tile cut inside a field', () => {
    expect(() => keepLayers(Uint8Array.from(layer('places').slice(0, 5)), new Set())).toThrow()
  })
})

describe('BASEMAP_LAYERS', () => {
  it('holds every basemap layer the style reads', () => {
    const used = new Set(
      labelLayers()
        .filter((l) => 'source' in l && l.source === BASEMAP_SOURCE)
        .map((l) => ('source-layer' in l ? l['source-layer'] : undefined)),
    )
    expect([...used].sort()).toEqual([...BASEMAP_LAYERS].sort())
  })
})
