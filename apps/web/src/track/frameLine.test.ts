import type { TrackLines } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { frameLine } from './frameLine'

vi.mock('../map/inset', () => ({
  SHOW_MS: 300,
  measureInset: () => ({ top: 400, right: 32, bottom: 200, left: 32 }),
}))
vi.mock('../media', () => ({ motionQuery: () => ({ matches: false }) }))

vi.stubGlobal('window', {})
vi.stubGlobal('requestAnimationFrame', (run: () => void) => run() ?? 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

const LINES: TrackLines = [
  [
    [0.65, 42.63],
    [0.66, 42.64],
  ],
]

/** A map in the middle of the flight to the line, which will land at these heights. */
function setup(ys: [number, number]) {
  const listeners = new Map<string, Set<() => void>>()
  const of = (type: string) => listeners.get(type) ?? new Set()
  let moving = false
  const presses = new Set<() => void>()
  const container = {
    clientWidth: 390,
    clientHeight: 844,
    addEventListener: (type: string, f: () => void) => type === 'pointerdown' && presses.add(f),
    removeEventListener: (type: string, f: () => void) =>
      type === 'pointerdown' && presses.delete(f),
  }
  const easeTo = vi.fn()
  const map = {
    getContainer: () => container,
    once: (type: string, f: () => void) => listeners.set(type, of(type).add(f)),
    off: (type: string, f: () => void) => of(type).delete(f),
    isMoving: () => moving,
    flyTo: () => {
      moving = true
    },
    easeTo,
    getCenter: () => ({ lng: 0.655, lat: 42.6 }),
    getZoom: () => 12,
    project: ([lng]: [number, number]) => ({ x: 195, y: lng === 0.65 ? ys[1] : ys[0] }),
  }
  const fire = (type: string) => {
    if (type === 'moveend') moving = false
    const now = [...of(type)]
    of(type).clear()
    for (const f of now) f()
  }
  const panel = { isConnected: true, getBoundingClientRect: () => ({}) }
  frameLine(map as unknown as MapLibreMap, panel as unknown as HTMLElement, LINES, { bearing: 0 })
  const press = () => {
    for (const f of [...presses]) f()
  }
  return { easeTo, fire, panel, press, left: () => presses.size + of('idle').size }
}

describe('frameLine', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup([350, 450])
  })

  it('brings back a line that landed under the panel, once the ground is read', () => {
    t.fire('moveend')
    expect(t.easeTo).not.toHaveBeenCalled()
    t.fire('idle')
    expect(t.easeTo).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ zoom: 12, duration: 300 }),
    )
    expect(t.left()).toBe(0)
  })

  it('leaves a line that landed clear', () => {
    t = setup([450, 600])
    t.fire('moveend')
    t.fire('idle')
    expect(t.easeTo).not.toHaveBeenCalled()
  })

  it.each([
    ['presses the map during the flight', () => [t.press, () => t.fire('moveend')]],
    ['presses it after the flight', () => [() => t.fire('moveend'), t.press]],
    ['moves it', () => [() => t.fire('moveend'), () => t.fire('movestart')]],
  ])('leaves the camera to a user who %s', (_, steps) => {
    for (const step of steps()) step()
    t.fire('idle')
    expect(t.easeTo).not.toHaveBeenCalled()
    expect(t.left()).toBe(0)
  })

  it('does nothing for a line that has been closed', () => {
    t.fire('moveend')
    t.panel.isConnected = false
    t.fire('idle')
    expect(t.easeTo).not.toHaveBeenCalled()
  })
})
