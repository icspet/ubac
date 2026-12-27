import { glacera, grafit, risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { MOUNTAIN_MIN_ZOOM } from '../labels/zoom-bands'
import { baseStyle } from '../style'
import { mapViews } from '../views'
import {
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

  it('hatch the views where no data colour would change under it', () => {
    expect(mapViews.map((v) => v.id).filter(glacierHatched)).toEqual(['relief', 'slope', 'sun'])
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
