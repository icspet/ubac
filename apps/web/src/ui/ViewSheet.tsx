import { FLIGHT, leavesGroundBare, type MapViewId } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  Children,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { motionQuery, ROOMY } from '../media'
import { Icon } from './Icon'
import { LineButtons } from './LineButtons'
import { PanelEdge } from './PanelEdge'
import { LineWarning, type SheetTab, SheetTabContext } from './SheetTabs'
import {
  folding,
  follow,
  givingWay,
  nextHeight,
  openness,
  restingHeight,
  roomFor,
  SHEET,
  type SheetHeight,
  type SheetStops,
  SLOP,
  sheetStops,
  speedOf,
  swallowClick,
  type Trail,
} from './sheet'
import { advance, atRest, type Spring } from './spring'
import { useMedia } from './useMedia'

/** A turn of a wheel smaller than this is not asking for another height. */
const WHEEL = 20
/** What the script says of a sheet that is dragged. */
const MARKS = ['data-tight', 'data-crowded', 'data-folded', 'data-over']
/** The least of the details that is worth scrolling under the head, in pixels. */
const BODY_LEFT = 96
/** The same in the panel of a computer. */
const DESK_BODY_LEFT = 160
/** What a line of words is for a wheel that counts in lines. */
const WHEEL_LINE = 16

/** Each view draws a sheet of its own, and the next one opens at the same height. */
let kept: SheetHeight = 'low'
/** The same on a computer, where a view shows its details or not. */
let keptOpen = false
/** The sheet on screen, whose low height is the one the page knows. */
let shownSheet: HTMLElement | null = null

/**
 * On a computer the head stays and the details scroll under it, with the wheel over either. A head
 * that leaves them next to no room scrolls with them.
 */
function scrollAsOne(section: HTMLElement) {
  const part = (name: string) => section.querySelector<HTMLElement>(`.view-sheet__${name}`)
  const [all, head, body] = ['all', 'head', 'body'].map(part)
  if (!all || !head || !body) return
  const fit = () => {
    const { maxHeight, paddingTop } = getComputedStyle(section)
    const room = Number.parseFloat(maxHeight) - Number.parseFloat(paddingTop) - head.offsetHeight
    section.toggleAttribute('data-tight', room < DESK_BODY_LEFT)
  }
  const turn = (part: HTMLElement, { ctrlKey, deltaY, deltaMode }: WheelEvent) => {
    if (ctrlKey) return
    part.scrollTop += deltaY * (deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE : 1)
  }
  const wheel = (event: WheelEvent) => {
    if (!body.contains(event.target as Node)) turn(body, event)
  }
  // The first row is not inside the panel, only over it.
  const picker = document.querySelector<HTMLElement>('.view-picker__button')
  const wheelOnPicker = (event: WheelEvent) =>
    turn(section.hasAttribute('data-tight') ? all : body, event)
  picker?.addEventListener('wheel', wheelOnPicker, { passive: true })
  const resized = new ResizeObserver(fit)
  for (const element of [document.documentElement, head]) resized.observe(element)
  section.addEventListener('wheel', wheel, { passive: true })
  return () => {
    resized.disconnect()
    section.removeAttribute('data-tight')
    section.removeEventListener('wheel', wheel)
    picker?.removeEventListener('wheel', wheelOnPicker)
  }
}

interface Props {
  map: MapLibreMap | null
  /** The view whose texts it holds. */
  view: string
  label: string
  title: string
  /** Beside the title, and still there at the low height: a date, the loading words. */
  aside?: ReactNode
  /** What changes what the view shows. Over the words, so that it does not move with them. */
  controls?: ReactNode
  /** Whether it is over its low height, for a view that says so itself; the others keep theirs. */
  raised?: boolean
  onRaise?: (raised: boolean) => void
  /** Under the title, on screen at every height. */
  peek: ReactNode
  /** Read at the middle and full heights. */
  children: ReactNode
  id?: string | undefined
  /** A card stands in its place. */
  'data-card'?: boolean | undefined
  /** The tab it is under while there are tabs. */
  tab?: SheetTab
  /** What the sheet of a line goes on saying of this view, beside its name and `date`. */
  said?: ReactNode
  date?: ReactNode
  section?: RefObject<HTMLElement | null>
}

/**
 * What a view, a line or the places say (spec 022). At the foot of a phone held upright it has
 * three heights, and is moved by `transform` alone, so dragging it lays nothing out and draws
 * nothing on the map. On a computer it stands at the left under the view picker, which is its first
 * row, and a button shows the details of a view.
 */
export function ViewSheet(props: Props) {
  const {
    map,
    view,
    label,
    title,
    aside,
    controls,
    peek,
    children,
    raised,
    onRaise,
    tab = 'view',
    said,
    date,
    section: given,
    ...rest
  } = props
  const own = useRef<HTMLElement>(null)
  const root = given ?? own
  const tabs = useContext(SheetTabContext)
  const away = tabs.tab !== null && tabs.tab !== tab
  // Beside the places only what the colours on the map need said of them, and nothing of a view
  // that has none.
  const brief = tabs.tab === 'places'
  const unsaid = brief && leavesGroundBare(view as MapViewId)
  const [height, setHeight] = useState<SheetHeight>('low')
  const desk = useMedia(ROOMY)
  const [open, setOpen] = useState(keptOpen)
  // What is used and not only read stays open, and some views have nothing more to say.
  const folds = raised === undefined && Children.toArray(children).length > 0
  const shown = desk ? (open || !folds ? 'full' : 'low') : height
  const actions = useRef<{
    press: () => void
    step: (up: boolean) => void
    raise: (up: boolean) => void
  }>(null)
  const first = useRef(raised)
  const told = useRef(onRaise)
  told.current = onRaise
  const onMap = useRef<() => void>(() => {})

  useLayoutEffect(() => {
    const section = root.current
    if (desk) {
      told.current?.(true)
      const stop = section ? scrollAsOne(section) : undefined
      return () => {
        stop?.()
        // Left there, it would be taken for raised on a phone.
        told.current?.(false)
      }
    }
    const part = (name: string) => section?.querySelector<HTMLElement>(`.view-sheet__${name}`)
    const [all, head, shown, body] = ['all', 'head', 'peek', 'body'].map(part)
    if (!section?.parentElement || !all || !head || !shown || !body) return
    const app = section.parentElement
    const page = document.documentElement.style
    let to: SheetHeight = kept === 'full' ? 'middle' : kept
    if (first.current !== undefined) to = first.current ? 'middle' : 'low'
    let room = 0
    let picker: HTMLElement | null | undefined
    let picks = 0
    // What scrolls at the full height: the details, or all of it where the head leaves them no room.
    let scroller = body
    let stops: SheetStops = { full: 0, low: 0 }
    let at: Spring = { x: 0, v: 0, target: 0 }
    let bar = 0
    let frame = 0
    // Behind the other tab, or under a card.
    let hidden = false

    // With no middle height, what is used raised is used at the full one.
    const there = (next: SheetHeight) =>
      stops[next] !== undefined ? next : first.current === undefined ? 'low' : 'full'
    const end = () => stops[there(to)] ?? 0

    const leave = () => {
      if (shownSheet !== section) return
      shownSheet = null
      page.removeProperty('--sheet-low')
    }

    const measure = () => {
      // Put away by the stylesheet it takes no room.
      if (!section.offsetHeight) return leave()
      const { scrollMarginBottom, scrollMarginTop } = getComputedStyle(section)
      const inset = Number.parseFloat(scrollMarginBottom) || 0
      bar = Number.parseFloat(scrollMarginTop) || 0
      // Asked each time: a view can get its controls once its data has come.
      picker = part('controls')
      picks = picker?.offsetHeight ?? 0
      room = roomFor(head.offsetHeight, to === 'low' ? 0 : room)
      const need = head.offsetHeight - picks
      const tight = head.offsetHeight + BODY_LEFT + bar > section.offsetHeight
      section.toggleAttribute('data-tight', tight)
      scroller = tight ? all : body
      stops = sheetStops(
        section.offsetHeight,
        app.clientHeight,
        inset,
        need,
        head.offsetHeight,
        room,
        bar,
      )
      shownSheet = section
      section.toggleAttribute('data-crowded', section.offsetTop + stops.low < SHEET.buttons)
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
      // At the low height the words are in the place of the controls, and on the way they slide
      // over them.
      if (picker) picker.style.opacity = String(Math.max(0, 1 - shut * 2))
      shown.style.transform = picks ? `translateY(${-picks * shut}px)` : ''
    }

    const settle = (next: SheetHeight, speed = 0) => {
      cancelAnimationFrame(frame)
      to = there(next)
      kept = to
      setHeight(to)
      told.current?.(to !== 'low')
      if (to !== 'full') all.scrollTop = body.scrollTop = 0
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
      raise: (up) => {
        if (up === (to === 'low')) settle(up ? 'middle' : 'low')
      },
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
      trail: Trail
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
        // At the full height the words scroll, until they are at their top and the finger goes down.
        const scrolls = to === 'full' && at.x < 1 && scroller.contains(drag.on)
        // That pull is taken from its first move: a browser let to begin a scroll keeps the finger.
        if (Math.abs(by) < SLOP && Math.abs(x - drag.x) < SLOP)
          return scrolls && by > 0 && scroller.scrollTop <= 0
        // Sideways it is not a drag.
        if (
          Math.abs(x - drag.x) > Math.abs(by) ||
          (scrolls && (by < 0 || scroller.scrollTop > 0))
        ) {
          drag = null
          return false
        }
        cancelAnimationFrame(frame)
        drag = { ...drag, y, from: at.x, moving: true }
        return true
      }
      at = { x: givingWay(stops, drag.from + by), v: 0, target: at.target }
      drag.trail = follow(drag.trail, y, performance.now())
      draw()
      return true
    }
    const release = () => {
      const was = drag
      drag = null
      if (!was?.moving) return
      const speed = speedOf(was.trail, performance.now())
      settle(restingHeight(stops, at.x, speed), speed)
      swallowClick(section)
    }

    // The first finger down is the one followed, whatever others come and go.
    let finger = -1
    const followed = (e: TouchEvent) => [...e.touches].find((t) => t.identifier === finger)
    const touchStart = (e: TouchEvent) => {
      const [touch] = e.touches
      if (e.touches.length !== 1 || !touch) return
      finger = touch.identifier
      begin(touch.clientX, touch.clientY, e.target)
    }
    const touchEnd = (e: TouchEvent) => {
      if (!followed(e)) release()
    }
    // Not passive: Safari scrolls with the gesture otherwise, and takes it.
    const touchMove = (e: TouchEvent) => {
      const touch = followed(e)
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
      if (to === 'low' || on.getBoundingClientRect().bottom > window.innerHeight - bar)
        settle('full')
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
          middle !== undefined && foot <= section.offsetHeight - middle - bar
            ? to === 'low'
              ? 'middle'
              : to
            : 'full',
        )
      })
    }

    section.addEventListener('touchstart', touchStart, { passive: true })
    section.addEventListener('touchmove', touchMove, { passive: false })
    section.addEventListener('touchend', touchEnd)
    section.addEventListener('touchcancel', touchEnd)
    section.addEventListener('mousedown', mouseDown)
    section.addEventListener('wheel', wheel, { passive: true })
    section.addEventListener('focusin', focused)
    section.addEventListener('click', opens)
    window.addEventListener('mousemove', mouseMove)
    window.addEventListener('mouseup', release)

    const fit = () => {
      const back = hidden
      hidden = !section.offsetHeight
      measure()
      if (hidden) return
      // The other tab may have been left at another height.
      if (back) {
        to = there(kept)
        at = { x: end(), v: 0, target: end() }
        setHeight(to)
        told.current?.(to !== 'low')
        return draw()
      }
      if (drag?.moving) return draw()
      if (there(to) !== to) return settle(to)
      if (atRest(at)) at = { x: end(), v: 0, target: end() }
      else at = { ...at, target: end() }
      draw()
    }
    hidden = !section.offsetHeight
    measure()
    to = there(to)
    if (!hidden) kept = to
    at = { x: end(), v: 0, target: end() }
    draw()
    setHeight(to)
    told.current?.(to !== 'low')
    const resized = new ResizeObserver(fit)
    for (const element of [section, app, head]) resized.observe(element)

    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
      actions.current = null
      onMap.current = () => {}
      leave()
      // On a computer it is where the stylesheet says.
      for (const moved of [section, body, shown, picker]) moved?.removeAttribute('style')
      for (const mark of MARKS) section.toggleAttribute(mark, false)
      section.removeEventListener('touchstart', touchStart)
      section.removeEventListener('touchmove', touchMove)
      section.removeEventListener('touchend', touchEnd)
      section.removeEventListener('touchcancel', touchEnd)
      section.removeEventListener('mousedown', mouseDown)
      section.removeEventListener('wheel', wheel)
      section.removeEventListener('focusin', focused)
      section.removeEventListener('click', opens)
      window.removeEventListener('mousemove', mouseMove)
      window.removeEventListener('mouseup', release)
    }
  }, [root, desk])

  useLayoutEffect(() => {
    if (raised !== undefined) actions.current?.raise(raised)
  }, [raised])

  // The keyboard goes to what a raised sheet covers: the map, its credit, the buttons at the top.
  useLayoutEffect(() => {
    const focused = ({ target }: FocusEvent) => {
      if (!(target instanceof Element) || !target.matches(':focus-visible')) return
      const { left, top, width, height } = target.getBoundingClientRect()
      const over = document.elementFromPoint(left + width / 2, top + height / 2)
      if (!root.current?.contains(target) && root.current?.contains(over)) onMap.current()
    }
    document.addEventListener('focusin', focused)
    return () => document.removeEventListener('focusin', focused)
  }, [root])

  // A press on the map is not one the sheet takes: the point is read as ever.
  useLayoutEffect(() => {
    if (!map) return
    const down = () => onMap.current()
    // The map flies to a place, which may be where the sheet is.
    const flies = (event: object) => {
      if (FLIGHT in event) down()
    }
    map.on('click', down)
    map.on('movestart', flies)
    return () => {
      map.off('click', down)
      map.off('movestart', flies)
    }
  }, [map])

  return (
    <section
      ref={root}
      className={`view-sheet view-sheet--${view}`}
      aria-label={label}
      data-at={shown}
      {...rest}
      hidden={away}
    >
      <div className="view-sheet__all">
        <div className="view-sheet__head">
          {!desk && (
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
          )}
          <div className="view-sheet__title">
            {/* On a computer the view picker, over it, says the name. */}
            <h2 dir="auto" className={desk && tab === 'view' ? 'visually-hidden' : undefined}>
              {title}
            </h2>
            <div className="view-sheet__aside">{aside}</div>
            {desk && folds && (
              <button
                type="button"
                className="view-sheet__more icon-button"
                aria-label="More about this view"
                aria-expanded={open}
                onClick={() => {
                  keptOpen = !open
                  setOpen(keptOpen)
                }}
              >
                <Icon name="info" />
              </button>
            )}
          </div>
          {desk && tab === 'line' && <LineButtons />}
          {controls && <div className="view-sheet__controls">{controls}</div>}
          <div className="view-sheet__peek">
            {!away && peek}
            {tab !== 'line' && <LineWarning />}
            {tab !== 'view' && !away && <div ref={tabs.setSlot} className="view-sheet__of-view" />}
          </div>
        </div>
        <div className="view-sheet__body" hidden={desk && raised === undefined && !(folds && open)}>
          {children}
        </div>
      </div>
      {desk && !away && <PanelEdge />}
      {away &&
        tab === 'view' &&
        tabs.slot &&
        !unsaid &&
        createPortal(
          <>
            <p className="legend__note">
              {/* The filter's own sentence names it, and what is set is read in its tab. */}
              {!(brief && view === 'filter') && (
                <>
                  <strong>{title}:</strong> {date}
                </>
              )}
            </p>{' '}
            {said}
          </>,
          tabs.slot,
        )}
    </section>
  )
}
