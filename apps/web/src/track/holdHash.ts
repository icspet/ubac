/** MapLibre's hash handler, which has no public switch. An e2e test guards the two names. */
interface HashedMap {
  _hash?: { _updateHash: () => void }
  on: (type: 'moveend', listener: () => void) => unknown
  off: (type: 'moveend', listener: () => void) => unknown
  once: (type: 'moveend', listener: () => void) => unknown
  isMoving: () => boolean
}

const INPUTS = ['pointerdown', 'wheel', 'keydown'] as const
const held = new WeakSet<object>()

/**
 * Stops the map writing its view to the link, for a move the app makes to somewhere the link
 * must not record. Call the returned function once that move has started: from the end of the
 * move, the next thing the user does turns the writing back on.
 */
export function holdHash(
  map: object,
  win: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
) {
  const target = map as HashedMap
  const hash = target._hash
  if (!hash) return () => {}
  target.off('moveend', hash._updateHash)
  held.add(target)
  const resume = () => {
    for (const type of INPUTS) win.removeEventListener(type, resume, true)
    if (!held.delete(target)) return
    target.on('moveend', hash._updateHash)
  }
  const arm = () => {
    for (const type of INPUTS) win.addEventListener(type, resume, true)
  }
  return () => {
    if (target.isMoving()) target.once('moveend', arm)
    else arm()
  }
}
