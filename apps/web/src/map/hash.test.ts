import { describe, expect, it } from 'vitest'
import { clampLocationHash, removeKeepingHash } from './hash'

/** A stand-in for window.location and window.history that MapLibre's hash would touch. */
function fakeWindow(hash: string) {
  const win = {
    location: { hash },
    history: {
      state: null,
      replaceState: (_state: unknown, _unused: string, url: string) => {
        win.location.hash = url
      },
    },
  }
  return win
}

describe('clampLocationHash', () => {
  it('rewrites a deep link below the minimum zoom', () => {
    const win = fakeWindow('#2/0/0')
    clampLocationHash(win)
    expect(win.location.hash).toBe('#5/0/0')
  })

  it('leaves a valid deep link alone', () => {
    const win = fakeWindow('#10/42.6/1.5')
    clampLocationHash(win)
    expect(win.location.hash).toBe('#10/42.6/1.5')
  })
})

describe('removeKeepingHash', () => {
  it('puts the deep link back after the map strips it on remove', () => {
    // React StrictMode in dev unmounts and remounts the map once; the second map must still
    // see the link.
    const win = fakeWindow('#10/42.6/1.5')
    const map = { remove: () => win.history.replaceState(null, '', '') }
    removeKeepingHash(map, win)
    expect(win.location.hash).toBe('#10/42.6/1.5')
  })

  it('writes nothing when there was no hash', () => {
    const win = fakeWindow('')
    let writes = 0
    const replace = win.history.replaceState
    win.history.replaceState = (...args) => {
      writes++
      replace(...args)
    }
    removeKeepingHash({ remove: () => {} }, win)
    expect(writes).toBe(0)
  })
})
