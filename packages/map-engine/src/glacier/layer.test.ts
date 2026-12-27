import { glacera, grafit, risc } from '@ubac/design-tokens'
import { describe, expect, it, vi } from 'vitest'
import { MOUNTAIN_MIN_ZOOM } from '../labels/zoom-bands'
import { baseStyle } from '../style'
import { mapViews } from '../views'
import {
  addGlacierImage,
  GLACIER_IMAGE,
  glacierHatched,
  glacierImage,
  glacierLayerIds,
  isOlderMountainArchive,
  setGlaciers,
} from './layer'

describe('glacier layers', () => {
  const { layers } = baseStyle()
  const ids = layers.map((l) => l.id)

  it('lie under the slope colours, so that they change none of them', () => {
    expect(glacierLayerIds()).toEqual([
      'mountain-glacier-area-pyrenees',
      'mountain-glacier-area-alps',
    ])
    for (const id of glacierLayerIds()) {
      expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('hillshade'))
      expect(ids.indexOf(id)).toBeLessThan(ids.indexOf('slope'))
    }
  })

  it('are a hatch from the zoom of the glacier names, with no outline', () => {
    for (const id of glacierLayerIds()) {
      expect(layers.find((l) => l.id === id)).toMatchObject({
        type: 'fill',
        'source-layer': 'glacier_area',
        minzoom: MOUNTAIN_MIN_ZOOM.glacier,
        paint: { 'fill-pattern': GLACIER_IMAGE, 'fill-antialias': false },
      })
    }
  })

  it('draw with the glacier token and a dark rim, and no warm colour', () => {
    const { data } = glacierImage()
    const used = new Set<string>()
    for (let i = 0; i < data.length; i += 4) {
      const hex = [...data.slice(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')
      if (data[i + 3]) used.add(`#${hex}`.toUpperCase())
    }
    expect([...used].sort()).toEqual([grafit[950], glacera].sort())
    expect(Object.values(risc)).not.toContain(glacera)
  })

  /** The pixels of a dash in a row or a column through a place, in CSS pixels, by their opacity. */
  const dashAt = (within: number, x: number, y: number) => {
    const { data, width } = glacierImage(within)
    const [column, row] = [x, y].map((v) => (v * 4) % width) as [number, number]
    const alpha = (c: number, r: number) => data[(r * width + c) * 4 + 3] as number
    const full = alpha(column, row)
    const along = Array.from({ length: width }, (_, i) => alpha(i, row))
    return { full, long: along.filter((a) => a === full).length }
  }

  it('keep each dash in its place on the ice from one zoom level to the next', () => {
    const DASH = 165
    for (const y of [0, 4, 8, 12]) {
      for (const x of y % 8 ? [4, 12] : [0, 8]) {
        expect(dashAt(1, x, y).full, `${x} ${y}`).toBe(DASH)
        // The ground is twice as wide on the next level.
        expect(dashAt(0, 2 * x, 2 * y).full, `${x} ${y} next`).toBe(DASH)
      }
    }
  })

  it('shrink the dashes as MapLibre widens them, and bring up the new ones little by little', () => {
    expect([0, 1].map((within) => dashAt(within, 0, 0).long)).toEqual([24, 2 * 12])
    const [start, half, end] = [0, 0.5, 1].map((within) => dashAt(within, 8, 0).full) as [
      number,
      number,
      number,
    ]
    expect(start).toBe(30)
    expect(half).toBeGreaterThan(start)
    expect(half).toBeLessThan(end)
  })

  it('draw the image again when the zoom has moved on, and not otherwise', () => {
    let zoom = 13
    const layer = { getCrossfadeParameters: () => ({ fromScale: 2, toScale: 1, t: 0 }) }
    const addImage = vi.fn()
    addGlacierImage({ addImage, getLayer: () => layer, getZoom: () => zoom } as never)
    const image = addImage.mock.calls[0]?.[1] as { data: Uint8Array; render: () => boolean }
    expect(image.data).toEqual(glacierImage(0).data)
    expect(image.render()).toBe(false)
    zoom = 14.5
    expect(image.render()).toBe(true)
    expect(image.data).toEqual(glacierImage(0.5).data)
    expect(image.render()).toBe(false)
    // No fade between two sizes of the pattern.
    expect(layer.getCrossfadeParameters()).toEqual({ fromScale: 1, toScale: 1, t: 1 })
  })

  it('hatch the views where no data colour would change under it', () => {
    expect(mapViews.map((v) => v.id).filter(glacierHatched)).toEqual([
      'relief',
      'slope',
      'winter',
      'sun',
    ])
  })

  it('take an archive built before glacier areas in silence, and nothing else', () => {
    const missing = (layer: string) => ({
      error: new Error(`Source layer "${layer}" does not exist on source "ubac-muntanya-alps"`),
    })
    expect(isOlderMountainArchive(missing('glacier_area'))).toBe(true)
    expect(isOlderMountainArchive(missing('piste_grade'))).toBe(true)
    expect(isOlderMountainArchive(missing('peak'))).toBe(false)
    expect(isOlderMountainArchive({ error: new Error('Bad response code: 500') })).toBe(false)
  })

  it('keep the layers on, unseen, in the other views, so that what is in view is still known', () => {
    const set: unknown[] = []
    setGlaciers({ setPaintProperty: (...args) => set.push(args) }, 'filter')
    expect(set).toEqual(glacierLayerIds().map((id) => [id, 'fill-opacity', 0]))
  })
})
