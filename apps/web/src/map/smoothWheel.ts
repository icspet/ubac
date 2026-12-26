import { isNotch, WHEEL_SHARE, wheelStep } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { motionQuery } from '../media'

/** Pixels of a line, where a browser counts the wheel in lines. As MapLibre does. */
const LINE = 40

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

  const give = (deltaY: number) => {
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
  const step = (now: number) => {
    const next = wheelStep(rest, now - last)
    last = now
    rest = next.rest
    give(next.give)
    frame = rest === 0 ? 0 : requestAnimationFrame(step)
  }
  const onWheel = (event: WheelEvent) => {
    if (ours.has(event)) return
    const { wheelDeltaY } = event as WheelEvent & { wheelDeltaY?: number }
    if (!isNotch(wheelDeltaY, event.ctrlKey) || motionQuery().matches) return
    event.preventDefault()
    event.stopPropagation()
    at = event
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1)
    // Turned the other way: what was left is dropped, so it answers at once.
    if (pixels * rest < 0) rest = 0
    // Shift is for precision, as in MapLibre.
    rest += (pixels * WHEEL_SHARE) / (event.shiftKey ? 4 : 1)
    if (frame) return
    // MapLibre takes a scroll that begins this small for a trackpad's, and adds no easing of its own.
    give(Math.sign(pixels) * 0.01)
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  // Pressing the map stops it, as it stops a flight.
  const stop = () => {
    cancelAnimationFrame(frame)
    frame = 0
    rest = 0
  }
  container.addEventListener('wheel', onWheel, { capture: true, passive: false })
  container.addEventListener('pointerdown', stop)
  return () => {
    stop()
    container.removeEventListener('wheel', onWheel, { capture: true })
    container.removeEventListener('pointerdown', stop)
  }
}
