import { clampHashZoom } from '@ubac/map-engine'

/** The parts of `window` that the map's `#zoom/lat/lng` hash lives in. */
export interface HashWindow {
  location: { hash: string }
  history: {
    state: unknown
    replaceState: (state: unknown, unused: string, url: string) => void
  }
}

/** Gives an address that says no place this one. One that says a place is left as it is. */
export function openAt(hash: string | null, win: HashWindow = window) {
  if (hash && !win.location.hash) win.history.replaceState(win.history.state, '', hash)
}

/** A deep link below the minimum zoom opens at the minimum instead of being ignored. */
export function clampLocationHash(win: HashWindow = window) {
  const hash = clampHashZoom(win.location.hash)
  if (hash) win.history.replaceState(win.history.state, '', hash)
}

/**
 * Removes the map but keeps the deep link: MapLibre strips the hash on remove, and React
 * StrictMode in dev removes the first map and creates a second one that must still read it.
 */
export function removeKeepingHash(map: { remove: () => void }, win: HashWindow = window) {
  const hash = win.location.hash
  map.remove()
  if (hash && win.location.hash !== hash) win.history.replaceState(win.history.state, '', hash)
}
