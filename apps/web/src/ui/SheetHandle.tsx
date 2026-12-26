import { type RefObject, useEffect, useRef, useState } from 'react'
import { motionQuery, PHONE_UPRIGHT } from '../media'
import { advance, atRest, type Spring } from './spring'

/** A press moves this much before it is a drag, so that the buttons beside the handle still work. */
const SLOP = 6
/** How far ahead a flick is followed to choose where the panel stops, in seconds. */
const AHEAD = 0.18

interface Props {
  /** What the panel is, for the button's name: "filter", "point". */
  name: string
  /** Where the panel is at the bottom of the screen. */
  media?: string
  /** Nothing in the panel gives way: it is dragged down to close it, and has its own close button. */
  whole?: boolean
  /** Dragged off the screen. */
  onClose: () => void
}

const KEEPS = '[data-sheet-keeps]'

/**
 * Lets a panel at the bottom of a phone be dragged down to see the map. It goes in the head of the
 * panel, which is what the finger drags. The panel has `data-sheet`, and the part of it that gives
 * way `data-sheet-gives`: everything else, the safety notes among it, stays on screen. So does
 * that part down to its last `data-sheet-keeps`. Past that, the whole panel goes down and closes.
 */
export function SheetHandle({ name, media = PHONE_UPRIGHT, whole: fixed = false, onClose }: Props) {
  const handle = useRef<HTMLElement>(null)
  const [small, setSmall] = useState(false)
  const toggle = useRef(() => {})
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const head = handle.current?.parentElement
    const panel = head?.closest<HTMLElement>('[data-sheet]')
    const part = panel?.querySelector<HTMLElement>('[data-sheet-gives]')
    if (!head || !panel) return
    const phone = window.matchMedia(media)
    /** How far down it is, in pixels, and its speed. */
    let at: Spring = { x: 0, v: 0, target: 0 }
    /** The part whole, and the panel once the part has given way. */
    let whole = 0
    let keep = 0
    let rest = 0
    let scrolled = 0
    let frame = 0

    const given = () => Math.max(0, whole - keep)
    /** Always of the panel as it is when whole, wherever it is now. */
    const measure = () => {
      panel.removeAttribute('data-sheet-moved')
      if (part) {
        part.style.height = ''
        whole = part.offsetHeight
        if (at.x === 0) scrolled = part.scrollTop
        const last = [...part.querySelectorAll(KEEPS)].at(-1)?.getBoundingClientRect().bottom
        keep = last ? last - part.getBoundingClientRect().top + part.scrollTop : 0
      }
      rest = panel.offsetHeight - given()
      draw()
    }
    const draw = () => {
      const down = Math.max(0, at.x)
      panel.toggleAttribute('data-sheet-moved', down > 0)
      if (part) {
        part.style.height = down > 0 ? `${Math.max(whole - down, Math.min(keep, whole))}px` : ''
        // What stays is at its top.
        if (down > 0) part.scrollTop = scrolled * Math.max(0, 1 - down / given())
      }
      const past = down - given()
      panel.style.translate = past > 0 ? `0 ${past}px` : ''
    }
    const settle = (target: number) => {
      cancelAnimationFrame(frame)
      setSmall(target > 0)
      at = { ...at, target }
      const end = () => {
        at = { x: target, v: 0, target }
        draw()
        if (target > given()) close.current()
      }
      if (motionQuery().matches) return end()
      let last = performance.now()
      const step = (now: number) => {
        at = advance(at, (now - last) / 1000)
        last = now
        if (atRest(at)) return end()
        draw()
        frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }
    toggle.current = () => {
      if (at.target === 0) measure()
      settle(at.target === 0 ? given() : 0)
    }

    /** `stop`: where it was going before the finger came. */
    let drag: { id: number; from: number; x: number; stop: number; moving: boolean } | null = null
    let trail: { y: number; t: number }[] = []
    const down = (event: PointerEvent) => {
      if (!phone.matches || drag || !event.isPrimary || event.button !== 0) return
      const stop = at.target
      drag = { id: event.pointerId, from: event.clientY, x: at.x, stop, moving: false }
      trail = [{ y: event.clientY, t: event.timeStamp }]
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== drag?.id) return
      // Let go outside the head, before it was a drag.
      if (event.buttons === 0) {
        drag = null
        return
      }
      const by = event.clientY - drag.from
      if (!drag.moving) {
        if (Math.abs(by) < SLOP) return
        // Caught on its way too: it goes on from where it is.
        cancelAnimationFrame(frame)
        if (at.x === 0) measure()
        drag = { ...drag, from: event.clientY, x: at.x, moving: true }
        head.setPointerCapture(event.pointerId)
        return
      }
      at = { ...at, x: Math.max(0, drag.x + by), v: 0 }
      trail = [
        ...trail.filter(({ t }) => event.timeStamp - t < 80),
        { y: event.clientY, t: event.timeStamp },
      ]
      draw()
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== drag?.id) return
      const { moving, stop } = drag
      drag = null
      if (!moving) return
      // Taken away by the browser, and not let go: it goes back.
      if (event.type === 'pointercancel') return settle(stop)
      const [first, last] = [trail[0], trail.at(-1)]
      const time = first && last ? (last.t - first.t) / 1000 : 0
      const still = !last || event.timeStamp - last.t > 80
      const v = first && last && time > 0 && !still ? (last.y - first.y) / time : 0
      at = { ...at, v }
      const ahead = at.x + v * AHEAD
      const stops = [0, given(), given() + rest]
      settle(stops.reduce((a, b) => (Math.abs(b - ahead) < Math.abs(a - ahead) ? b : a)))
      // The click that ends a drag is not a press of the button under the finger.
      const swallow = (click: Event) => {
        click.preventDefault()
        click.stopPropagation()
      }
      head.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => head.removeEventListener('click', swallow, { capture: true }))
    }
    const whenSmall = () => at.target > 0 && settle(0)
    // A bulletin that arrives with the panel small can bring an alert, which has to stay too.
    const refit = () => {
      if (at.x === 0 && at.target === 0) return
      const before = whole
      const closing = !drag?.moving && at.target > given()
      measure()
      if (closing) return
      if (drag?.moving || at.target === 0) {
        // Its top stays under the finger, or goes on up from where it was.
        const x = Math.max(0, at.x + whole - before)
        if (drag) drag.x += x - at.x
        at = { ...at, x }
      } else {
        cancelAnimationFrame(frame)
        at = { x: given(), v: 0, target: given() }
      }
      draw()
    }
    const arrived = new MutationObserver(refit)
    if (part) arrived.observe(part, { childList: true, characterData: true, subtree: true })
    // Narrower, the same words take more lines. Its height is what the drag changes.
    let width = panel.offsetWidth
    const resized = new ResizeObserver(() => {
      if (panel.offsetWidth === width) return
      width = panel.offsetWidth
      refit()
    })
    resized.observe(panel)
    const reset = () => {
      cancelAnimationFrame(frame)
      at = { x: 0, v: 0, target: 0 }
      drag = null
      setSmall(false)
      draw()
    }

    head.addEventListener('pointerdown', down)
    head.addEventListener('pointermove', move)
    head.addEventListener('pointerup', up)
    head.addEventListener('pointercancel', up)
    // Something in the part is used, or another of its tabs is asked for: it opens again.
    part?.addEventListener('focusin', whenSmall)
    panel.addEventListener('change', whenSmall)
    phone.addEventListener('change', reset)
    return () => {
      reset()
      arrived.disconnect()
      resized.disconnect()
      head.removeEventListener('pointerdown', down)
      head.removeEventListener('pointermove', move)
      head.removeEventListener('pointerup', up)
      head.removeEventListener('pointercancel', up)
      part?.removeEventListener('focusin', whenSmall)
      panel.removeEventListener('change', whenSmall)
      phone.removeEventListener('change', reset)
    }
  }, [media])

  if (fixed) return <span ref={handle} className="sheet-handle" aria-hidden="true" />

  return (
    <button
      ref={handle as RefObject<HTMLButtonElement>}
      type="button"
      className="sheet-handle"
      aria-label={
        small ? `Show the whole ${name} panel` : `Shrink the ${name} panel to see the map`
      }
      aria-expanded={!small}
      onClick={() => toggle.current()}
    />
  )
}
