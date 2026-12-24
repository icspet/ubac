import { describe, expect, it } from 'vitest'
import {
  cameraForResult,
  clampHashZoom,
  compassLabel,
  compassRotation,
  formatCamera,
  isTilted,
  MAP_MIN_ZOOM,
  parseCamera,
  sameCamera,
  views,
} from './camera'
import type { SearchResult } from './geocode/types'

describe('camera', () => {
  it('stops zooming out at z5, where the Pyrenees or the Alps still fit', () => {
    expect(MAP_MIN_ZOOM).toBe(5)
  })

  it('keeps every named view at or above the minimum zoom', () => {
    for (const [name, view] of Object.entries(views)) {
      expect(view.zoom, name).toBeGreaterThanOrEqual(MAP_MIN_ZOOM)
    }
  })
})

describe('clampHashZoom', () => {
  it('raises a deep link below the minimum zoom to the minimum', () => {
    expect(clampHashZoom('#2/0/0')).toBe('#5/0/0')
    expect(clampHashZoom('#0.5/42.6/1.5/-18/62')).toBe('#5/42.6/1.5/-18/62')
  })

  it('keeps any other parameters after the view', () => {
    expect(clampHashZoom('#3/42.6/1.5&layer=slope')).toBe('#5/42.6/1.5&layer=slope')
  })

  it('leaves a view at or above the minimum alone', () => {
    expect(clampHashZoom('#5/0/0')).toBeNull()
    expect(clampHashZoom('#11.6/42.62/1.55/-18/62')).toBeNull()
  })

  it('leaves an empty or malformed hash to MapLibre', () => {
    expect(clampHashZoom('')).toBeNull()
    expect(clampHashZoom('#')).toBeNull()
    expect(clampHashZoom('#about')).toBeNull()
    expect(clampHashZoom('#x/0/0')).toBeNull()
    expect(clampHashZoom('#2/0')).toBeNull()
    // A named hash (`hash: 'map'`) is not the format this app uses.
    expect(clampHashZoom('#map=2/0/0')).toBeNull()
  })
})

describe('cameraForResult', () => {
  const size = { width: 1440, height: 900 }
  const base = { id: 'x', name: 'X', country: 'Andorra', point: [1.5, 42.6] as [number, number] }
  const at = (type: SearchResult['type'], extent?: SearchResult['extent']) =>
    cameraForResult({ ...base, type, extent }, size, false)

  it.each([
    ['Peak', 13, 60],
    ['Village', 13, 50],
    ['Town', 12, 45],
    ['Hut', 14, 55],
    ['Pass', 13.5, 55],
  ] as const)('%s lands at z%s and %s degrees of pitch', (type, zoom, pitch) => {
    const cam = at(type)
    expect(cam.zoom).toBe(zoom)
    expect(cam.pitch).toBe(pitch)
    expect(cam.center).toEqual([1.5, 42.6])
  })

  it('ignores an extent for a peak, a hut, a pass, a village and a town', () => {
    const extent: [number, number, number, number] = [1, 42, 2, 43]
    for (const type of ['Peak', 'Hut', 'Pass', 'Village', 'Town'] as const) {
      expect(at(type, extent).zoom).toBe(at(type).zoom)
    }
  })

  it('uses z12 for a glacier, a valley or a place without an extent', () => {
    for (const type of ['Glacier', 'Valley', 'Place'] as const) {
      expect(at(type).zoom).toBe(12)
    }
  })

  it('fits the box of a ski area up to z14 and 55 degrees', () => {
    const cam = at('Ski area', [1.4741019, 42.6164067, 1.5053804, 42.6383686])
    expect(cam.zoom).toBe(14)
    expect(cam.pitch).toBe(55)
    expect(cam.center[0]).toBeCloseTo(1.4897, 3)
    expect(cam.center[1]).toBeCloseTo(42.6274, 3)
  })

  it('fits a box too big for the cap at a lower zoom, and never below the minimum zoom', () => {
    const wide = at('Ski area', [1.2, 42.4, 1.9, 42.9])
    expect(wide.zoom).toBeLessThan(14)
    expect(wide.zoom).toBeGreaterThanOrEqual(MAP_MIN_ZOOM)
    expect(at('Valley', [-20, 35, 40, 70]).zoom).toBe(MAP_MIN_ZOOM)
  })

  it('fits a narrow phone screen at a lower zoom than a wide one', () => {
    const extent: [number, number, number, number] = [1.45, 42.6, 1.53, 42.66]
    const phone = cameraForResult(
      { ...base, type: 'Ski area', extent },
      { width: 390, height: 844 },
      false,
    )
    expect(phone.zoom).toBeLessThan(at('Ski area', extent).zoom)
  })

  it('lands Ordino-Arcalís within 2 km of 42.627 N 1.491 E, at z12 to z14', () => {
    const cam = at('Ski area', [1.4741019, 42.6164067, 1.5053804, 42.6383686])
    const dLat = (cam.center[1] - 42.627) * 111.2
    const dLng = (cam.center[0] - 1.491) * 111.2 * Math.cos((42.627 * Math.PI) / 180)
    expect(Math.hypot(dLat, dLng)).toBeLessThan(2)
    expect(cam.zoom).toBeGreaterThanOrEqual(12)
    expect(cam.zoom).toBeLessThanOrEqual(14)
  })

  it('flies for 2.4 s, or jumps under reduced motion', () => {
    expect(cameraForResult({ ...base, type: 'Peak' }, size, false).duration).toBe(2400)
    expect(cameraForResult({ ...base, type: 'Peak' }, size, true).duration).toBe(0)
  })

  it('does not set a bearing, so the map keeps its own', () => {
    expect(at('Peak')).not.toHaveProperty('bearing')
  })
})

describe('compassRotation', () => {
  it('turns the needle against the map bearing so it keeps pointing at north', () => {
    expect(compassRotation(0)).toBe(0)
    expect(compassRotation(135)).toBe(-135)
    expect(compassRotation(-18)).toBe(18)
  })

  it('never returns negative zero', () => {
    expect(Object.is(compassRotation(0), 0)).toBe(true)
    expect(Object.is(compassRotation(-0), 0)).toBe(true)
  })
})

describe('compassLabel', () => {
  it('names the action and the bearing in whole degrees', () => {
    expect(compassLabel(135)).toBe('Reset bearing to north, bearing 135°')
    expect(compassLabel(0)).toBe('Reset bearing to north, bearing 0°')
    expect(compassLabel(134.6)).toBe('Reset bearing to north, bearing 135°')
  })

  it('reads a negative bearing as a compass bearing from 0 to 359', () => {
    expect(compassLabel(-18)).toBe('Reset bearing to north, bearing 342°')
    expect(compassLabel(-180)).toBe('Reset bearing to north, bearing 180°')
    expect(compassLabel(359.6)).toBe('Reset bearing to north, bearing 0°')
  })
})

describe('sameCamera', () => {
  const camera = { lng: 1.55, lat: 42.62, zoom: 11.6, pitch: 62, bearing: -18 }

  it('takes rounding as the same place', () => {
    expect(sameCamera(camera, { ...camera, lng: 1.550001, zoom: 11.601, bearing: 342 })).toBe(true)
  })

  it('sees a pan, a zoom, a tilt and a turn', () => {
    expect(sameCamera(camera, { ...camera, lng: 1.56 })).toBe(false)
    expect(sameCamera(camera, { ...camera, zoom: 11 })).toBe(false)
    expect(sameCamera(camera, { ...camera, pitch: 40 })).toBe(false)
    expect(sameCamera(camera, { ...camera, bearing: 0 })).toBe(false)
  })
})

describe('formatCamera and parseCamera', () => {
  const camera = { lng: 0.6571, lat: 42.6368, zoom: 12.34, pitch: 55, bearing: -18 }

  it('reads back what it wrote, in the order of the address', () => {
    expect(formatCamera(camera)).toBe('#12.34/42.6368/0.6571/-18/55')
    expect(parseCamera(formatCamera(camera))).toEqual(camera)
  })

  it('takes a short address, flat and north up', () => {
    expect(parseCamera('#10/42.6/1.5')).toEqual({
      zoom: 10,
      lat: 42.6,
      lng: 1.5,
      bearing: 0,
      pitch: 0,
    })
  })

  it('raises a zoom below the minimum, as for a link', () => {
    expect(parseCamera('#2/42.6/1.5')?.zoom).toBe(5)
  })

  it('brings a longitude past the date line back', () => {
    expect(parseCamera('#8/10/365')?.lng).toBeCloseTo(5)
  })

  it.each([
    '',
    'nonsense',
    '{"zoom":8}',
    '#8/42',
    '#8/x/1',
    '#8//1',
    '#8/91/1',
    '#8/42/1/200/0',
    '#8/42/1/0/85',
    '#8/42/1/0/-1',
    '#99/42/1',
    '#8/42/Infinity',
    '#8/42/1/0/0/0',
  ])('refuses %j', (text) => {
    expect(parseCamera(text)).toBeNull()
  })
})

describe('isTilted', () => {
  it('is false for a flat map, give or take rounding', () => {
    expect(isTilted(0)).toBe(false)
    expect(isTilted(0.3)).toBe(false)
    expect(isTilted(2)).toBe(true)
    expect(isTilted(60)).toBe(true)
  })
})
