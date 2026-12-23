import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { advance, clampSpan, FRAME_MS, retarget, type Spring, springFrames, squash } from './spring'

/**
 * Moves the highlight under the checked item. The whole move is handed to the browser as one
 * `transform` animation, which it plays off the main thread: the map's redraw after a pick does
 * not stall it. Position and width are two springs with the same stiffness; the element keeps one
 * width during a move and the width spring scales it.
 */
function createHighlight(group: HTMLElement, highlight: HTMLElement) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  let pos: Spring | null = null
  let size: Spring | null = null
  /** The width the element really has; the transform scales it to the springing width. */
  let elementWidth = 0
  let move: { animation: Animation; frames: ReturnType<typeof springFrames> } | null = null
  let view = ''
  /** Left edge of the first item and right edge of the last: the highlight stays between them. */
  let bounds = { min: 0, max: 0 }

  const transform = (p: Spring, w: Spring) => {
    const k = squash(p.v)
    const squashed = k.x * w.x
    const span = clampSpan(p.x + w.x / 2 - squashed / 2, squashed, bounds.min, bounds.max)
    // The element is `elementWidth` wide and scales about its centre, so shift that centre to
    // the middle of the span.
    const shift = span.left + span.width / 2 - elementWidth / 2
    const sx = span.width / elementWidth
    return `translateX(${shift.toFixed(2)}px) scale(${sx.toFixed(4)}, ${k.y.toFixed(4)})`
  }

  /**
   * Stops the move, leaving the springs where they are now. Returns the time of that, so that a
   * move from there carries on without standing still for a frame.
   */
  const stop = (): number | undefined => {
    if (!move) return
    const { animation, frames } = move
    move = null
    const elapsed = Number(animation.currentTime ?? 0)
    const at = Math.min(Math.floor(elapsed / FRAME_MS), frames.length - 1)
    const frame = frames[at]
    if (frame) {
      const over = (elapsed - at * FRAME_MS) / 1000
      pos = advance(frame.pos, over)
      size = advance(frame.size, over)
    }
    // Undefined for a move that had not started: the next one starts when the browser is ready.
    const since = elapsed > 0 ? Number(document.timeline.currentTime ?? 0) : undefined
    animation.cancel()
    reduce.removeEventListener('change', onReduceChange)
    return since
  }

  /** On its label: gives the element the final width so the transform is a plain move again. */
  const rest = (p: Spring, w: Spring) => {
    elementWidth = w.x
    highlight.style.width = `${elementWidth}px`
    highlight.style.transform = transform(p, w)
  }

  const play = (since: number | undefined) => {
    if (!pos || !size) return
    const frames = springFrames(pos, size)
    const animation = highlight.animate(
      frames.map((f) => ({ transform: transform(f.pos, f.size) })),
      // Held at the end until the element has its final width.
      { duration: (frames.length - 1) * FRAME_MS, easing: 'linear', fill: 'forwards' },
    )
    if (since !== undefined) animation.startTime = since
    move = { animation, frames }
    reduce.addEventListener('change', onReduceChange)
    animation.onfinish = () => {
      const last = frames.at(-1)
      if (move?.animation !== animation || !last) return
      stop()
      pos = last.pos
      size = last.size
      rest(pos, size)
    }
  }

  /** Puts the highlight on the item for `next`: springing there, or straight there. */
  const place = (next: string, animate: boolean) => {
    view = next
    highlight.style.visibility = next ? '' : 'hidden'
    if (!next) {
      // The next view starts on its label, with no spring from where the last one was.
      stop()
      pos = null
      size = null
      return
    }
    const item = group.querySelector(`input[value="${next}"]`)?.closest('label')
    if (!item) return
    // Read every layout value first, then write.
    const g = group.getBoundingClientRect()
    const r = item.getBoundingClientRect()
    const x = r.left - g.left - group.clientLeft
    const top = r.top - g.top - group.clientTop
    const { width, height } = r
    const items = group.querySelectorAll('label')
    const first = items[0]?.getBoundingClientRect()
    const lastItem = items[items.length - 1]?.getBoundingClientRect()
    if (first && lastItem) {
      bounds = {
        min: first.left - g.left - group.clientLeft,
        max: lastItem.right - g.left - group.clientLeft,
      }
    }
    highlight.style.height = `${height}px`
    highlight.style.top = `${top}px`
    // Retargeting keeps position and speed, so a new pick mid-flight turns without a jump.
    const since = stop()
    if (!pos || !size || !animate || reduce.matches) {
      pos = { x, v: 0, target: x }
      size = { x: width, v: 0, target: width }
      rest(pos, size)
      return
    }
    pos = retarget(pos, x)
    size = retarget(size, width)
    play(since)
  }

  function onReduceChange() {
    place(view, false)
  }

  /** Re-measures after a layout change, keeping any move under way. */
  const refresh = () => place(view, move !== null)

  return { place, refresh, stop }
}

interface Props<T extends string> {
  /** The name of the group, for screen readers. */
  legend: string
  /** The name its radios share. */
  name: string
  options: readonly { id: T; label: ReactNode }[]
  /** Null while none is picked. */
  value: T | null
  onChange: (id: T) => void
  className?: string
}

/** A segmented control: radios in a group, with a highlight that springs under the checked one. */
export function Segmented<T extends string>(props: Props<T>) {
  const { legend, name, options, value, onChange, className = 'segmented' } = props
  const groupRef = useRef<HTMLFieldSetElement>(null)
  const highlightRef = useRef<HTMLSpanElement>(null)
  const engine = useRef<ReturnType<typeof createHighlight> | null>(null)

  useLayoutEffect(() => {
    const group = groupRef.current
    const highlight = highlightRef.current
    if (!group || !highlight) return
    const e = createHighlight(group, highlight)
    engine.current = e
    // Fonts loading or the viewport changing moves the items: follow them.
    const resize = new ResizeObserver(e.refresh)
    resize.observe(group)
    return () => {
      resize.disconnect()
      e.stop()
      engine.current = null
    }
  }, [])

  useLayoutEffect(() => {
    engine.current?.place(value ?? '', true)
  }, [value])

  return (
    <fieldset ref={groupRef} className={className}>
      <legend className="visually-hidden">{legend}</legend>
      <span ref={highlightRef} className="segmented__highlight" aria-hidden="true" />
      {options.map((option) => (
        <label key={option.id} className="segmented__item">
          <input
            type="radio"
            name={name}
            value={option.id}
            checked={value === option.id}
            onChange={() => onChange(option.id)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  )
}
