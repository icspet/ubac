import { describe, expect, it, vi } from 'vitest'
import { type SteadyMap, steadyGlaciers } from './steady'

function fakeMap(drawnAt: (number | undefined)[], terrain = true) {
  let onZoom = () => {}
  let zoom = 13
  const tiles = drawnAt.map((_zoom) => ({
    rttObjects: _zoom === undefined ? [] : [undefined, { fingerprint: { _zoom } }],
    releaseRTT: vi.fn(),
  }))
  const map: SteadyMap = {
    getZoom: () => zoom,
    on: (_, listener) => {
      onZoom = listener
    },
    off: vi.fn(),
    painter: 'painter',
    terrain: terrain ? { tileManager: { getRenderableTiles: () => tiles } } : null,
  }
  const zoomTo = (to: number) => {
    zoom = to
    onZoom()
  }
  return { map, zoomTo, dropped: () => tiles.map((t) => t.releaseRTT.mock.calls.length) }
}

describe('steadyGlaciers', () => {
  it('drops one picture at each step of a zoom, the one most out of date', () => {
    const { map, zoomTo, dropped } = fakeMap([13.4, 13, 13.6])
    steadyGlaciers(map)
    zoomTo(13.7)
    expect(dropped()).toEqual([0, 1, 0])
  })

  it('looks at the zoom going out as well', () => {
    const { map, zoomTo, dropped } = fakeMap([13, 13.4])
    steadyGlaciers(map)
    zoomTo(12.9)
    expect(dropped()).toEqual([0, 1])
  })

  it('leaves the pictures that are nearly right, and the tiles with none', () => {
    const { map, zoomTo, dropped } = fakeMap([13, undefined])
    steadyGlaciers(map)
    zoomTo(13.05)
    expect(dropped()).toEqual([0, 0])
  })

  it('leaves the pictures farther out than the hatch, so that it goes at once', () => {
    const { map, zoomTo, dropped } = fakeMap([11.2])
    steadyGlaciers(map)
    zoomTo(10.9)
    expect(dropped()).toEqual([0])
  })

  it('does nothing without the 3D terrain, and stops', () => {
    const { map, zoomTo } = fakeMap([13], false)
    const stop = steadyGlaciers(map)
    expect(() => zoomTo(14)).not.toThrow()
    stop()
    expect(map.off).toHaveBeenCalled()
  })
})
