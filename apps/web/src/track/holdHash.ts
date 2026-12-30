interface HashHandler {
  _updateHash: () => void
  /** What it writes. A method of the class, so an own one covers it. */
  getHashString?: () => string
}

/** A map with MapLibre's hash handler, which has no public switch. E2e tests guard the names. */
interface HashedMap {
  _hash?: HashHandler
  on: (type: 'moveend', listener: () => void) => unknown
  off: (type: 'moveend', listener: () => void) => unknown
  once: (type: 'moveend', listener: () => void) => unknown
  isMoving: () => boolean
  getCenter?: () => { lng: number; lat: number }
  getZoom?: () => number
}

/**
 * How far the centre (degrees, some 10 m) and the zoom may shift and still be the same place: a
 * resize moves nothing, and tilting or turning over the relief can change them by a hair.
 */
const SAME = [1e-4, 1e-4, 0.05]

/** The place the camera looks at. Not how it is tilted or turned: that goes to no other place. */
const place = (map: HashedMap) => [
  map.getCenter?.().lng ?? 0,
  map.getCenter?.().lat ?? 0,
  map.getZoom?.() ?? 0,
]

const INPUTS = ['pointerdown', 'wheel', 'keydown'] as const
/** For each map held, takes away what waits to turn the writing back on. */
const waiting = new WeakMap<object, () => void>()

const heldMaps = new WeakSet<object>()

/** Whether the map is where the link must not record: between a hold and the user's next move. */
export const isHashHeld = (map: object) => heldMaps.has(map)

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
  heldMaps.add(target)
  // An earlier hold must not end this one.
  waiting.get(target)?.()
  target.off('moveend', hash._updateHash)
  // MapLibre writes up to 300 ms after a move ends: what is still to be written is the view the map
  // is leaving. While already held, that is the one kept before.
  if (hash.getHashString && !Object.hasOwn(hash, 'getHashString')) {
    const left = hash.getHashString()
    hash.getHashString = () => left
  }
  let held: number[] = []
  let landed = false
  let taken = false
  // Turning the phone ends a "move" too, and so do the 3D button and the compass: nothing is
  // written until the map is at another place or zoom.
  const wait = () => {
    if (place(target).every((value, i) => Math.abs(value - (held[i] ?? 0)) <= (SAME[i] ?? 0)))
      return
    target.off('moveend', wait)
    delete hash.getHashString
    heldMaps.delete(target)
    target.on('moveend', hash._updateHash)
    hash._updateHash()
  }
  const cancel = () => {
    target.off('moveend', arm)
    target.off('moveend', wait)
    for (const type of INPUTS) win.removeEventListener(type, resume, true)
  }
  const resume = () => {
    for (const type of INPUTS) win.removeEventListener(type, resume, true)
    // Before the move has ended, the user is taking the map over from it.
    if (landed) target.on('moveend', wait)
    else taken = true
  }
  const arm = () => {
    held = place(target)
    landed = true
    if (taken) target.on('moveend', wait)
  }
  waiting.set(target, cancel)
  return () => {
    if (waiting.get(target) !== cancel) return
    for (const type of INPUTS) win.addEventListener(type, resume, true)
    if (target.isMoving()) target.once('moveend', arm)
    else arm()
  }
}

/** Makes the move without the link taking the place of the line. */
export function unlinked(map: object, move: () => void) {
  const release = holdHash(map)
  try {
    move()
  } finally {
    release()
  }
}
