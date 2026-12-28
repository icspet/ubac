/**
 * The line a link carries (spec 018), taken off the address before the map reads it: it is not
 * shared again by accident, nor kept in later history entries. It waits here until it is opened.
 */
import { LINE_HASH } from '@ubac/map-engine'

/** The parts of `window` a link is read from. */
export interface LinkWindow {
  location: { hash: string; pathname: string; search: string; reload: () => void }
  history: {
    state: unknown
    replaceState: (state: unknown, unused: string, url: string) => void
  }
  addEventListener: (type: 'hashchange', listener: (event: { newURL: string }) => void) => void
}

let waiting: string | null = null
const listeners = new Set<() => void>()

function take(win: LinkWindow, hash = win.location.hash) {
  if (!hash.startsWith(LINE_HASH)) return
  waiting = hash.slice(LINE_HASH.length)
  const { hash: now, pathname, search } = win.location
  if (now.startsWith(LINE_HASH)) {
    win.history.replaceState(win.history.state, '', `${pathname}${search}`)
  }
  for (const listener of listeners) listener()
}

/**
 * Takes the line the page was opened with, and each one put in the address afterwards. Called before
 * the map is made, so that this listens to the address first.
 */
export function watchLinks(win: LinkWindow = window) {
  take(win)
  // The address of the event and not of the page: a map that comes to rest writes its place there
  // between the change and this call, and the line would be lost.
  win.addEventListener('hashchange', ({ newURL }) => take(win, new URL(newURL).hash))
}

/** The payload of the link still to be opened. */
export const linkWaiting = () => waiting

export function linkOpened(payload: string) {
  if (waiting === payload) waiting = null
}

/**
 * Puts the waiting link back in the address and loads the page again: a browser may not ask twice
 * for code that failed to load.
 */
export function retryLink(win: LinkWindow = window) {
  if (waiting === null) return
  const { pathname, search } = win.location
  win.history.replaceState(win.history.state, '', `${pathname}${search}${LINE_HASH}${waiting}`)
  win.location.reload()
}

export function onLink(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
