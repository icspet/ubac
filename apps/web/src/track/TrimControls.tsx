import type { Trim } from '@ubac/map-engine/profile'
import { formatDistance } from './format'

const STEP = 10

interface Props {
  /** Metres of the whole line. */
  length: number
  trim: Trim
  onChange: (trim: Trim) => void
}

/** Hides metres at the start and the end. The file's line is not changed. */
export function TrimControls({ length, trim, onChange }: Props) {
  const max = Math.ceil(length / STEP) * STEP
  const controls = [
    ['start', 'Trim start'],
    ['end', 'Trim end'],
  ] as const
  return (
    <fieldset className="trim">
      <legend className="visually-hidden">Trim the line</legend>
      {controls.map(([key, name]) => (
        <label key={key} className="trim__control">
          <span>{name}</span>
          <span className="trim__value">{formatDistance(trim[key])}</span>
          <input
            type="range"
            aria-label={name}
            aria-valuetext={formatDistance(trim[key])}
            min={0}
            max={max}
            step={STEP}
            value={trim[key]}
            onChange={(event) => onChange({ ...trim, [key]: Number(event.target.value) })}
          />
        </label>
      ))}
      <button
        type="button"
        className="profile__button"
        disabled={trim.start === 0 && trim.end === 0}
        onClick={() => onChange({ start: 0, end: 0 })}
      >
        Undo trim
      </button>
    </fieldset>
  )
}
