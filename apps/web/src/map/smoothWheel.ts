import { NOTCH_PIXELS, notchesOf, type WheelTurn, wheelStep } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { motionQuery } from '../media'

/** MapLibre takes a scroll this small for a trackpad's, and zooms by it with no easing of its own. */
const TRACKPAD_TOUCH = 0.01

/**
 * Gives the notches of a mouse wheel to the map as one continuous scroll (`wheelStep`). The map
 * still does the zoom, round the pointer and over the terrain; a trackpad and a pinch go to it
 * untouched, and so does everything with less motion asked for. Returns the way to undo it.
 */
export function smoothWheel(map: MapLibreMap): () => void {
  const container = map.getCanvasContainer()
  const ours = new WeakSet<Event>()
  let rest = 0
  let frame = 0
  let last = 0
  let at: WheelEvent | undefined

  const send = (deltaY: number) => {
    if (!at) return
    const { clientX, clientY } = at
    // Up to the window too, where a held link waits for the user to move the map (`holdHash`).
    const event = new WheelEvent('wheel', {
      deltaY,
      clientX,
      clientY,
      bubbles: true,
      cancelable: true,
    })
    ours.add(event)
    container.dispatchEvent(event)
  }
  // After a slow frame MapLibre asks again what is turning, and a wheel's scroll zooms far less.
  const give = (deltaY: number) => {
    send(Math.sign(deltaY) * TRACKPAD_TOUCH)
    send(deltaY)
  }
  const step = (now: number) => {
    const next = wheelStep(rest, now - last)
    last = now
    rest = next.rest
    give(next.give)
    frame = rest === 0 ? 0 : requestAnimationFrame(step)
  }
  const onWheel = (event: WheelEvent) => {
    if (ours.has(event)) return
    const notches = notchesOf(event as WheelTurn)
    if (notches === 0 || motionQuery().matches) return
    event.preventDefault()
    event.stopPropagation()
    at = event
    // Shift is for precision, as in MapLibre.
    const pixels = (notches * NOTCH_PIXELS) / (event.shiftKey ? 4 : 1)
    // Turned the other way: what was left is dropped, so it answers at once.
    if (pixels * rest < 0) rest = 0
    rest += pixels
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  // What is left would cancel any other move: a press or a key anywhere, or a flight, ends it.
  const stop = () => {
    // A scroll that is not ours is the map's own to end.
    if (!frame) return
    cancelAnimationFrame(frame)
    frame = 0
    rest = 0
    // The map eases in what it was given last, over the move that starts.
    if (map.scrollZoom.isZooming()) map.scrollZoom.reset()
  }
  container.addEventListener('wheel', onWheel, { capture: true, passive: false })
  const onMoveStart = (event: { originalEvent?: unknown }) => {
    if (!event.originalEvent) stop()
  }
  map.on('movestart', onMoveStart)
  window.addEventListener('pointerdown', stop, true)
  window.addEventListener('keydown', stop, true)
  return () => {
    stop()
    map.off('movestart', onMoveStart)
    container.removeEventListener('wheel', onWheel, { capture: true })
    window.removeEventListener('pointerdown', stop, true)
    window.removeEventListener('keydown', stop, true)
  }
}
