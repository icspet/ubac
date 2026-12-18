import type { ViewName } from '@ubac/map-engine'
import { useLayoutEffect, useRef } from 'react'
import { advance, atRest, retarget, type Spring, squash } from './spring'

const options: { id: ViewName; label: string }[] = [
  { id: 'europe', label: 'Europe' },
  { id: 'pirineus', label: 'Pyrenees' },
  { id: 'chamonix', label: 'Chamonix' },
]

interface Props {
  value: ViewName
  onChange: (view: ViewName) => void
}

/**
 * Moves the highlight under the checked item. Per frame it writes only `transform`, straight to
 * the DOM, so React does not render while it moves. Size changes are written once per move.
 */
function createHighlight(group: HTMLElement, highlight: HTMLElement) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  let spring: Spring | null = null
  let frame = 0
  let last = 0
  let view = ''

  const draw = (s: Spring) => {
    const k = squash(s.v)
    highlight.style.transform = `translateX(${s.x.toFixed(2)}px) scale(${k.x.toFixed(4)}, ${k.y.toFixed(4)})`
  }

  const tick = (now: number) => {
    if (!spring) return
    spring = advance(spring, Math.max(0, now - last) / 1000)
    last = now
    draw(spring)
    frame = atRest(spring) ? 0 : requestAnimationFrame(tick)
  }

  const stop = () => {
    cancelAnimationFrame(frame)
    frame = 0
  }

  /** Puts the highlight on the item for `next`: springing there, or straight there. */
  const place = (next: string, animate: boolean) => {
    view = next
    const item = group.querySelector(`input[value="${next}"]`)?.closest('label')
    if (!item) return
    highlight.style.width = `${item.offsetWidth}px`
    highlight.style.height = `${item.offsetHeight}px`
    highlight.style.top = `${item.offsetTop}px`
    const x = item.offsetLeft
    if (!spring || !animate || reduce.matches) {
      stop()
      spring = { x, v: 0, target: x }
      draw(spring)
      return
    }
    // Retargeting keeps position and speed, so a new pick mid-flight turns without a jump.
    spring = retarget(spring, x)
    if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }

  /** Re-measures after a layout change, keeping any move under way. */
  const refresh = () => place(view, frame !== 0)

  return { place, refresh, stop }
}

export function ViewSwitcher({ value, onChange }: Props) {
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
    engine.current?.place(value, true)
  }, [value])

  return (
    <fieldset ref={groupRef} className="segmented">
      <legend className="visually-hidden">Area</legend>
      <span ref={highlightRef} className="segmented__highlight" aria-hidden="true" />
      {options.map((option) => (
        <label key={option.id} className="segmented__item">
          <input
            type="radio"
            name="view"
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
