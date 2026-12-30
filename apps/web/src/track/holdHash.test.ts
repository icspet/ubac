import { describe, expect, it } from 'vitest'
import { holdHash, isHashHeld } from './holdHash'

/** A map with MapLibre's events and its private hash handler, and a window that takes a key. */
function setup() {
  const listeners = new Set<() => void>()
  const once = new Set<() => void>()
  let writes = 0
  let moving = false
  let zoom = 10
  let lng = 1
  const update = () => {
    writes++
  }
  listeners.add(update)
  /** MapLibre's: `getHashString` is a method of the class. */
  class Hash {
    _updateHash = update
    getHashString() {
      return `#${zoom}`
    }
  }
  const hash = new Hash()
  const map = {
    _hash: hash,
    on: (_: string, f: () => void) => listeners.add(f),
    off: (_: string, f: () => void) => {
      listeners.delete(f)
      once.delete(f)
    },
    once: (_: string, f: () => void) => once.add(f),
    isMoving: () => moving,
    getZoom: () => zoom,
    getCenter: () => ({ lng, lat: 42 }),
  }
  /** `same`: a resize, which ends a move without going anywhere. */
  const moveEnd = (same = false) => {
    moving = false
    if (!same) zoom += 1
    const fired = [...listeners, ...once]
    once.clear()
    for (const f of fired) f()
  }
  const inputs = new Set<() => void>()
  const win = {
    addEventListener: (type: string, f: () => void) => type === 'keydown' && inputs.add(f),
    removeEventListener: (type: string, f: () => void) => type === 'keydown' && inputs.delete(f),
  } as unknown as Window
  /** What the panel does to frame a line: hold, start the flight, release. */
  const fly = () => {
    const release = holdHash(map, win)
    // A new flight ends the one under way first.
    if (moving) moveEnd()
    moving = true
    release()
  }
  return {
    map,
    fly,
    moveEnd,
    /** A move of the user's that shifts the view or zooms it by this much. */
    shift: (east: number, closer: number) => {
      lng += east
      zoom += closer
      moveEnd(true)
    },
    key: () => {
      for (const f of [...inputs]) f()
    },
    writes: () => writes,
    /** What a write that was still waiting puts in the link. */
    link: () => hash.getHashString(),
  }
}

describe('holdHash', () => {
  it('writes nothing for the flight, and writes again after the user does something', () => {
    const t = setup()
    t.fly()
    t.moveEnd()
    expect(t.writes()).toBe(0)
    t.key()
    t.moveEnd()
    expect(t.writes()).toBe(1)
  })

  it('writes nothing when the screen turns after a button press', () => {
    const t = setup()
    t.fly()
    t.moveEnd()
    t.key()
    t.moveEnd(true)
    expect(t.writes()).toBe(0)
    t.moveEnd()
    expect(t.writes()).toBe(1)
  })

  it('stays held for a tilt or a turn, which shift the view by a hair at most', () => {
    const t = setup()
    t.fly()
    t.moveEnd()
    t.key()
    t.shift(0, 0)
    t.shift(0.00005, 0.01)
    expect(t.writes()).toBe(0)
    expect(isHashHeld(t.map)).toBe(true)
  })

  it.each([
    ['a pan', 0.001, 0],
    ['a zoom', 0, 0.2],
  ])('writes again after %s', (_, east, closer) => {
    const t = setup()
    t.fly()
    t.moveEnd()
    t.key()
    t.shift(east, closer)
    expect(t.writes()).toBe(1)
  })

  it('stays held through a second flight with a key press, after the first one ended', () => {
    const t = setup()
    t.fly()
    t.moveEnd()
    t.fly()
    t.key()
    t.moveEnd()
    expect(t.writes()).toBe(0)
  })

  it('writes again when the user takes the map over in the middle of the flight', () => {
    const t = setup()
    t.fly()
    t.key()
    // The flight ends where the user cut it, and then so does the user's own move.
    t.moveEnd()
    expect(t.writes()).toBe(0)
    t.moveEnd()
    expect(t.writes()).toBe(1)
  })

  it('stays held after a tap during the flight that moves nothing', () => {
    const t = setup()
    t.fly()
    t.key()
    t.moveEnd()
    t.moveEnd(true)
    expect(t.writes()).toBe(0)
    expect(isHashHeld(t.map)).toBe(true)
  })

  it('stays held when the second file arrives during the first flight', () => {
    const t = setup()
    t.fly()
    t.fly()
    t.key()
    t.moveEnd()
    expect(t.writes()).toBe(0)
    t.key()
    t.moveEnd()
    expect(t.writes()).toBe(1)
  })

  it('lets a write that was still waiting put only the view the map left', () => {
    const t = setup()
    t.fly()
    t.moveEnd()
    expect(t.link()).toBe('#10')
    // A second file, opened from the place of the first.
    t.fly()
    t.moveEnd()
    expect(t.link()).toBe('#10')
    t.key()
    t.moveEnd()
    expect(t.link()).toBe('#13')
  })
})

describe('isHashHeld', () => {
  it('says so from the hold until the user has moved the map', () => {
    const t = setup()
    expect(isHashHeld(t.map)).toBe(false)
    t.fly()
    t.moveEnd()
    expect(isHashHeld(t.map)).toBe(true)
    t.key()
    expect(isHashHeld(t.map)).toBe(true)
    t.moveEnd()
    expect(isHashHeld(t.map)).toBe(false)
  })
})
