import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import {
  addDays,
  addMonths,
  dayText,
  longDayText,
  monthOf,
  monthText,
  WEEKDAYS,
  weekday,
  weeksOf,
} from './month'
import { useEscape } from './useEscape'
import { useOutside } from './useOutside'

interface Props {
  /** As `2026-12-26`. */
  value: string
  today: string
  onChange: (day: string) => void
}

/** Where a key takes the day that has the focus. */
function moveBy(event: KeyboardEvent, day: string): string | undefined {
  switch (event.key) {
    case 'ArrowLeft':
      return addDays(day, -1)
    case 'ArrowRight':
      return addDays(day, 1)
    case 'ArrowUp':
      return addDays(day, -7)
    case 'ArrowDown':
      return addDays(day, 7)
    case 'Home':
      return addDays(day, -weekday(day))
    case 'End':
      return addDays(day, 6 - weekday(day))
    case 'PageUp':
      return addMonths(day, event.shiftKey ? -12 : -1)
    case 'PageDown':
      return addMonths(day, event.shiftKey ? 12 : 1)
  }
}

/** The day, as a button that opens a calendar of ours over the panel. */
export function DayPicker({ value, today, onChange }: Props) {
  const [open, setOpen] = useState(false)
  /** The day the keyboard is on; its month is the one shown. */
  const [at, setAt] = useState(value)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const grid = useRef<HTMLTableElement>(null)
  /** The next render moves the focus to `at`: not when a button turned the month. */
  const follow = useRef(false)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `at` is what moves the focus
  useEffect(() => {
    if (!open || !follow.current) return
    follow.current = false
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }, [open, at])

  const toggle = () => {
    if (!open) {
      setAt(value)
      follow.current = true
    }
    setOpen(!open)
  }
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const pick = (day: string) => {
    onChange(day)
    close()
  }

  useEscape(open, (event) => {
    event.preventDefault()
    event.stopPropagation()
    close()
  })
  useOutside(root, open, () => setOpen(false))

  const month = monthOf(at)
  return (
    <div ref={root} className="day-picker">
      <button
        ref={button}
        type="button"
        className="day-picker__button"
        aria-label={`Day: ${longDayText(value)}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        {dayText(value)}
        <Icon name="chevron" />
      </button>
      <div
        className="day-picker__panel raised"
        role="dialog"
        aria-label="Choose a day"
        hidden={!open}
      >
        <div className="day-picker__head">
          <p className="day-picker__month" aria-live="polite">
            {monthText(month)}
          </p>
          <button
            type="button"
            className="day-picker__today"
            disabled={value === today && month === monthOf(today)}
            onClick={() => pick(today)}
          >
            Today
          </button>
          <button
            type="button"
            className="day-picker__turn icon-button"
            aria-label="Previous month"
            onClick={() => setAt(addMonths(at, -1))}
          >
            <Icon name="back" />
          </button>
          <button
            type="button"
            className="day-picker__turn day-picker__turn--next icon-button"
            aria-label="Next month"
            onClick={() => setAt(addMonths(at, 1))}
          >
            <Icon name="back" />
          </button>
        </div>
        <table
          ref={grid}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the arrow keys move in it
          role="grid"
          aria-label={monthText(month)}
          onKeyDown={(event) => {
            const next = moveBy(event, at)
            if (!next) return
            event.preventDefault()
            follow.current = true
            setAt(next)
          }}
        >
          <thead>
            <tr>
              {WEEKDAYS.map(([short, long]) => (
                <th key={short} scope="col" abbr={long}>
                  {short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the weeks of a month never reorder
              <tr key={i}>
                {week.map((day, k) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: nor do the days of a week
                  <td key={k}>
                    {day && (
                      <button
                        type="button"
                        className="day-picker__day"
                        aria-label={longDayText(day)}
                        aria-pressed={day === value}
                        aria-current={day === today ? 'date' : undefined}
                        tabIndex={day === at ? 0 : -1}
                        onClick={() => pick(day)}
                      >
                        {Number(day.slice(8))}
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
