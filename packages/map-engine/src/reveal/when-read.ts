/**
 * Waits to change a source until it has read the last change. MapLibre 6.23 calls a tile loaded at
 * the first of two answers for it, so with two reads out it would call a source read while the old
 * one is still drawn. One read at a time keeps `isSourceLoaded` true to what is on the map.
 */

/** The part of the MapLibre map used here, so tests can stand one in. */
export interface ReadMap {
  getSource: (id: string) => unknown
  isSourceLoaded: (id: string) => boolean
  on: (type: string, listener: () => void) => unknown
  off: (type: string, listener: () => void) => unknown
}

/** A read ends with one of the first two; a tile dropped on the way fires neither. */
const ENDS = ['sourcedata', 'error', 'idle']

/**
 * Calls `change` once: now if the source is not reading, or else when it stops. A source that is
 * gone has nothing to wait for. Returns a stop, after which `change` is not called.
 */
export function whenSourceRead(map: ReadMap, source: string, change: () => void): () => void {
  const stop = () => {
    for (const type of ENDS) map.off(type, check)
  }
  const check = () => {
    if (map.getSource(source) && !map.isSourceLoaded(source)) return
    stop()
    change()
  }
  for (const type of ENDS) map.on(type, check)
  check()
  return stop
}
