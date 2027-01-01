import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { motionQuery } from '../media'
import {
  folding,
  givingWay,
  nextHeight,
  openness,
  restingHeight,
  SHEET,
  type SheetHeight,
  type SheetStops,
  sheetStops,
} from './sheet'
import { advance, atRest, type Spring } from './spring'

/** A press moves this much before it is a drag, so that what is on the sheet can still be pressed. */
const SLOP = 6
/** The speed of the finger is that of its last moments. */
const TRAIL_MS = 80
/** A turn of a wheel smaller than this is not asking for another height. */
const WHEEL = 20

/** Each view draws a sheet of its own, and the next one opens at the same height. */
let kept: SheetHeight = 'low'

interface Props {
  map: MapLibreMap | null
  /** The view whose texts it holds. */
  view: string
  label: string
  title: string
  /** Beside the title, and still there at the low height: a date, the loading words. */
  aside: ReactNode
  /** What changes what the view shows. Over the words, so that it does not move with them. */
  controls?: ReactNode
  /** Under the title, on screen at every height. */
  peek: ReactNode
  /** Read at the middle and full heights. */
  children: ReactNode
  id?: string
  /** A card stands in its place. */
  'data-card'?: boolean
}

/**
 * The panel at the foot of a phone held upright, with three heights (spec 022). It is moved by
 * `transform` alone, so dragging it lays nothing out and draws nothing on the map.
 */
export function ViewSheet(props: Props) {
  const { map, view, label, title, aside, controls, peek, children, ...rest } = props
  const root = useRef<HTMLElement>(null)
  const [height, setHeight] = useState<SheetHeight>(() => (kept === 'full' ? 'middle' : kept))
  const actions = useRef<{ press: () => void; step: (up: boolean) => void }>(null)
  const onMap = useRef<() => void>(() => {})

  useLayoutEffect(() => {
    const section = root.current
    const part = (name: string) => section?.querySelector<HTMLElement>(`.view-sheet__${name}`)
    const [head, grab, side, shown, body] = ['head', 'grab', 'aside', 'peek', 'body'].map(part)
    if (!section?.parentElement || !head || !grab || !side || !shown || !body) return
    const app = section.parentElement
    const page = document.documentElement.style
    let to: SheetHeight = kept === 'full' ? 'middle' : kept
    let stops: SheetStops = { full: 0, low: 0 }
    let at: Spring = { x: 0, v: 0, target: 0 }
    let frame = 0

    const there = (next: SheetHeight) => (stops[next] === undefined ? 'low' : next)
    const end = () => stops[there(to)] ?? 0

    const measure = () => {
      // Put away by the stylesheet it takes no room.
      if (!section.offsetHeight) return void page.removeProperty('--sheet-low')
      const inset = Number.parseFloat(getComputedStyle(section).scrollMarginBottom) || 0
      const gap = Number.parseFloat(getComputedStyle(head).paddingBottom) || 0
      const need = grab.offsetHeight + side.offsetHeight + shown.offsetHeight + gap
      stops = sheetStops(section.offsetHeight, app.clientHeight, inset, need)
      page.setProperty('--sheet-low', `${section.offsetHeight - stops.low}px`)
    }

    const draw = () => {
      const y = at.x
      const open = openness(stops, y)
      const edge = SHEET.side * open
      const foot = SHEET.radius * Math.min(1, open * 4)
      const shut = folding(stops, y)
      section.style.transform = `translate3d(0, ${y}px, 0)`
      section.style.clipPath = `inset(0 ${edge}px ${Math.max(0, y) + edge}px ${edge}px round ${SHEET.radius}px ${SHEET.radius}px ${foot}px ${foot}px)`
      section.toggleAttribute('data-folded', shut > 0.5)
      // Higher than halfway to the middle it goes over the top row.
      section.toggleAttribute('data-over', y < (stops.middle ?? stops.low) / 2)
      body.style.opacity = String(Math.max(0, 1 - shut * 1.4))
    }

    const settle = (next: SheetHeight, speed = 0) => {
      cancelAnimationFrame(frame)
      to = there(next)
      kept = to
      setHeight(to)
      if (to !== 'full') body.scrollTop = 0
      at = { x: at.x, v: speed, target: end() }
      if (motionQuery().matches) {
        at = { x: at.target, v: 0, target: at.target }
        return draw()
      }
      let last = performance.now()
      const step = (now: number) => {
        at = advance(at, Math.max(0, now - last) / 1000)
        last = now
        draw()
        if (!atRest(at)) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }

    actions.current = {
      press: () => settle(to === 'full' ? 'low' : nextHeight(stops, to, true)),
      step: (up) => settle(nextHeight(stops, to, up)),
    }
    onMap.current = () => {
      if (to !== 'low') settle('low')
    }

    let drag: {
      x: number
      y: number
      from: number
      on: Node
      moving: boolean
      trail: { y: number; t: number }[]
    } | null = null

    const begin = (x: number, y: number, on: EventTarget | null) => {
      // A slider and a calendar take the finger for themselves.
      if (!(on instanceof Element) || on.closest('input[type="range"], [role="dialog"]')) return
      drag = { x, y, from: at.x, on, moving: false, trail: [{ y, t: performance.now() }] }
    }
    /** Whether the finger moves the sheet; if not, the words scroll. */
    const carry = (x: number, y: number) => {
      if (!drag) return false
      const by = y - drag.y
      if (!drag.moving) {
        if (Math.abs(by) < SLOP && Math.abs(x - drag.x) < SLOP) return false
        // Sideways, or at the full height where the words scroll until they are at their top and
        // the finger goes down.
        const scrolls = to === 'full' && at.x < 1 && body.contains(drag.on)
        if (Math.abs(x - drag.x) > Math.abs(by) || (scrolls && (by < 0 || body.scrollTop > 0))) {
          drag = null
          return false
        }
        cancelAnimationFrame(frame)
        drag = { ...drag, y, from: at.x, moving: true }
        return true
      }
      at = { x: givingWay(stops, drag.from + by), v: 0, target: at.target }
      const t = performance.now()
      drag.trail = [...drag.trail.filter((p) => t - p.t < TRAIL_MS), { y, t }]
      draw()
      return true
    }
    const release = () => {
      const was = drag
      drag = null
      if (!was?.moving) return
      const [first, last] = [was.trail[0], was.trail.at(-1)]
      const fresh = last && performance.now() - last.t < TRAIL_MS
      const speed =
        fresh && first && last.t > first.t ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0
      settle(restingHeight(stops, at.x, speed), speed)
      // The click that ends a drag is not a press of the button under the finger.
      const swallow = (click: Event) => {
        click.preventDefault()
        click.stopPropagation()
      }
      section.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => section.removeEventListener('click', swallow, { capture: true }))
    }

    const touchStart = (e: TouchEvent) => {
      const [touch] = e.touches
      if (e.touches.length === 1 && touch) begin(touch.clientX, touch.clientY, e.target)
    }
    // Not passive: Safari scrolls with the gesture otherwise, and takes it.
    const touchMove = (e: TouchEvent) => {
      const [touch] = e.touches
      if (touch && carry(touch.clientX, touch.clientY)) e.preventDefault()
    }
    const mouseDown = (e: MouseEvent) => {
      if (e.button === 0) begin(e.clientX, e.clientY, e.target)
    }
    const mouseMove = (e: MouseEvent) => void carry(e.clientX, e.clientY)
    const wheel = (e: WheelEvent) => {
      if (to !== 'full' && Math.abs(e.deltaY) > WHEEL && atRest(at))
        settle(nextHeight(stops, to, e.deltaY > 0))
    }
    // The keyboard goes to what is under the foot of the screen, or a calendar opens: it rises.
    const focused = (e: FocusEvent) => {
      const on = e.target as Element
      if (to === 'full' || !body.contains(on) || !on.matches(':focus-visible')) return
      if (to === 'low' || on.getBoundingClientRect().bottom > window.innerHeight) settle('full')
    }
    // A calendar opens over the sheet: it rises until the whole of it is on the screen.
    const opens = (e: MouseEvent) => {
      if (to === 'full' || !(e.target as Element).closest('[aria-haspopup="dialog"]')) return
      requestAnimationFrame(() => {
        const open = section.querySelector<HTMLElement>('[role="dialog"]:not([hidden])')
        if (!open) return
        const foot = open.offsetTop + open.offsetHeight
        const middle = stops.middle
        settle(
          middle !== undefined && foot <= section.offsetHeight - middle
            ? to === 'low'
              ? 'middle'
              : to
            : 'full',
        )
      })
    }

    section.addEventListener('touchstart', touchStart, { passive: true })
    section.addEventListener('touchmove', touchMove, { passive: false })
    section.addEventListener('touchend', release)
    section.addEventListener('touchcancel', release)
    section.addEventListener('mousedown', mouseDown)
    section.addEventListener('wheel', wheel, { passive: true })
    section.addEventListener('focusin', focused)
    section.addEventListener('click', opens)
    window.addEventListener('mousemove', mouseMove)
    window.addEventListener('mouseup', release)

    const fit = () => {
      measure()
      if (drag?.moving) return draw()
      if (atRest(at)) at = { x: end(), v: 0, target: end() }
      else at = { ...at, target: end() }
      draw()
    }
    measure()
    at = { x: end(), v: 0, target: end() }
    draw()
    setHeight(to)
    const resized = new ResizeObserver(fit)
    for (const element of [section, app, side, shown]) resized.observe(element)

    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
      page.removeProperty('--sheet-low')
      section.removeEventListener('touchstart', touchStart)
      section.removeEventListener('touchmove', touchMove)
      section.removeEventListener('touchend', release)
      section.removeEventListener('touchcancel', release)
      section.removeEventListener('mousedown', mouseDown)
      section.removeEventListener('wheel', wheel)
      section.removeEventListener('focusin', focused)
      section.removeEventListener('click', opens)
      window.removeEventListener('mousemove', mouseMove)
      window.removeEventListener('mouseup', release)
    }
  }, [])

  // A press on the map is not one the sheet takes: the point is read as ever.
  useLayoutEffect(() => {
    if (!map) return
    const down = () => onMap.current()
    map.on('click', down)
    return () => {
      map.off('click', down)
    }
  }, [map])

  return (
    <section
      ref={root}
      className={`view-sheet view-sheet--${view}`}
      aria-label={label}
      data-at={height}
      {...rest}
    >
      <div className="view-sheet__head">
        <button
          type="button"
          className="view-sheet__grab"
          aria-label="Change the height of the panel"
          aria-expanded={height !== 'low'}
          onClick={() => actions.current?.press()}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            actions.current?.step(event.key === 'ArrowUp')
          }}
        />
        <div className="view-sheet__title">
          <h2>{title}</h2>
          <div className="view-sheet__aside">{aside}</div>
        </div>
        {controls && <div className="view-sheet__controls">{controls}</div>}
        <div className="view-sheet__peek">{peek}</div>
      </div>
      <div className="view-sheet__body">{children}</div>
    </section>
  )
}
