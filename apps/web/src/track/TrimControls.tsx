import type { Trim } from '@ubac/map-engine/profile'
import { formatDistance } from '@ubac/map-engine/profile'
import { clampTrim, TRIM_STEP } from '@ubac/map-engine/track'
import type { CSSProperties, PointerEvent } from 'react'
import { Icon } from '../ui/Icon'

/**
 * The panel keeps its size while a control is dragged: what is said about the line changes with
 * the trim, and the control would move from under the finger.
 */
function holdSize(event: PointerEvent<HTMLElement>) {
  const panel = event.currentTarget.closest<HTMLElement>('.track-panel')
  if (!panel) return
  panel.style.height = `${panel.getBoundingClientRect().height}px`
  const release = () => {
    panel.style.height = ''
    window.removeEventListener('pointerup', release)
    window.removeEventListener('pointercancel', release)
  }
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
}

interface Props {
  /** Metres of the whole line. */
  length: number
  trim: Trim
  onChange: (trim: Trim) => void
}

/** One line with a handle at each end: hides metres at the start and the end. The file's line is not changed. */
export function TrimControls({ length, trim, onChange }: Props) {
  const max = Math.ceil(length / TRIM_STEP) * TRIM_STEP
  const controls = [
    ['start', 'Trim start'],
    ['end', 'Trim end'],
  ] as const
  return (
    <fieldset className="trim" onPointerDown={holdSize}>
      <legend className="visually-hidden">Trim the line</legend>
      <div className="trim__names" aria-hidden="true">
        {controls.map(([key, name]) => (
          <span key={key}>
            {name} <span className="trim__value">{formatDistance(trim[key])}</span>
          </span>
        ))}
      </div>
      <div
        className="trim__line"
        style={
          {
            '--start': trim.start / max,
            '--end': trim.end / max,
          } as CSSProperties
        }
      >
        {controls.map(([key, name]) => (
          <input
            key={key}
            type="range"
            className={`trim__${key}`}
            // The end is measured back from the end of the line: 0 is on the right.
            dir={key === 'end' ? 'rtl' : 'ltr'}
            // With the two together, the one that still has room to go back is on top.
            data-over={key === 'start' ? trim.start > length / 2 : trim.start <= length / 2}
            aria-label={name}
            aria-valuetext={formatDistance(trim[key])}
            min={0}
            max={max}
            step={TRIM_STEP}
            value={trim[key]}
            onChange={(event) =>
              onChange(clampTrim({ ...trim, [key]: Number(event.target.value) }, key, length))
            }
          />
        ))}
      </div>
      <button
        type="button"
        className="profile__button"
        disabled={trim.start === 0 && trim.end === 0}
        onClick={() => onChange({ start: 0, end: 0 })}
      >
        <Icon name="undo" />
        Undo trim
      </button>
    </fieldset>
  )
}
