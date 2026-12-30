import type { Map as MapLibreMap } from 'maplibre-gl'

const PRESSES = ['pointerdown', 'wheel'] as const

/**
 * Calls `correct` once a move that has just started has ended, the ground has been read and the
 * panels have taken their size: a glacier in sight adds its note to them. What the move aimed at
 * can then be under one. Not called if the user presses the map, or if it moves again before: the
 * camera stays where they have it.
 */
export function onceLanded(map: MapLibreMap, correct: () => void): void {
  const container = map.getContainer()
  let frame = 0
  // The notes are asked for in the frame after `idle` (`useInView`), and drawn before the next.
  const settle = () => {
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        leave()
        correct()
      })
    })
  }
  const wait = () => {
    map.once('idle', settle)
    map.once('movestart', leave)
  }
  // A press stops a flight half way, with no move of its own.
  const leave = () => {
    cancelAnimationFrame(frame)
    map.off('moveend', wait)
    map.off('idle', settle)
    map.off('movestart', leave)
    for (const type of PRESSES) container.removeEventListener(type, leave, true)
  }
  for (const type of PRESSES) container.addEventListener(type, leave, true)
  if (map.isMoving()) map.once('moveend', wait)
  else wait()
}
