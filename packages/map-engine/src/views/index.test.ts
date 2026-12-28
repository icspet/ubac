import { describe, expect, it } from 'vitest'
import { ELEVATION_LAYER } from '../layers/elevation-layer'
import { SLOPE_LAYER } from '../layers/slope-layer'
import { baseStyle } from '../style'
import { leavesGroundBare, mapViews, readsPoints, setMapView } from './index'

function fakeMap() {
  const visibility = new Map<string, string>()
  return {
    visibility,
    setLayoutProperty: (layer: string, _name: 'visibility', value: string) =>
      void visibility.set(layer, value),
  }
}

describe('map views', () => {
  it('lists the views in the order of the picker', () => {
    expect(mapViews.map((v) => [v.id, v.label])).toEqual([
      ['relief', 'Relief'],
      ['slope', 'Slope'],
      ['elevation', 'Elevation'],
      ['avalanche', 'Avalanche'],
      ['winter', 'Winter'],
      ['stations', 'Stations'],
      ['aerial', 'Aerial'],
      ['sun', 'Sun'],
      ['filter', 'Filter'],
    ])
  })

  it('shows the layers of one view at a time', () => {
    const map = fakeMap()
    const shown = () =>
      [...map.visibility].filter(([, value]) => value === 'visible').map(([layer]) => layer)
    setMapView(map, 'slope')
    expect(shown()).toEqual([SLOPE_LAYER])
    setMapView(map, 'elevation')
    expect(shown()).toEqual([ELEVATION_LAYER])
    setMapView(map, 'relief')
    expect(shown()).toEqual([])
    // Never over the slope colours: its own layer is added by the app.
    setMapView(map, 'slope')
    setMapView(map, 'filter')
    expect(shown()).toEqual([])
  })

  it('names only layers the style has, each hidden at the start', () => {
    const { layers } = baseStyle()
    for (const id of mapViews.flatMap((v) => v.layers)) {
      expect(layers.find((l) => l.id === id)?.layout?.visibility, id).toBe('none')
    }
  })

  it('reads no point where a figure beside the data would read as a rating', () => {
    expect(mapViews.filter((v) => !readsPoints(v.id)).map((v) => v.id)).toEqual([
      'avalanche',
      'stations',
    ])
  })

  it('paints nothing on the ground in Relief and Stations', () => {
    expect(mapViews.filter((v) => leavesGroundBare(v.id)).map((v) => v.id)).toEqual([
      'relief',
      'stations',
    ])
  })
})
