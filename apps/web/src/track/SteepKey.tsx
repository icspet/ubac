import type { ProfileColumn } from '@ubac/map-engine/profile'
import { columnClass } from '@ubac/map-engine/track'
import { SLOPE_NOTE } from '../ui/filterNote'
import { BULLETINS_URL } from './LineProfileView'

const CLASSES = [
  [0, 'Under 30°'],
  [30, '30°'],
  [35, '35°'],
  [40, '40°'],
  [45, '45°'],
] as const

interface Props {
  columns: readonly ProfileColumn[]
  /** The line is being read again, and has no marks: kept for its height, as the charts are. */
  stale: boolean
  /** The charts, which say what slope is not, are folded. */
  warn: boolean
}

/** What the colours of the line on the map are. */
export function SteepKey({ columns, stale, warn }: Props) {
  return (
    <div className="steep-key" data-stale={stale}>
      <p className="profile__text">
        Line colour: estimated terrain slope.
        {warn && (
          <>
            {' '}
            {SLOPE_NOTE}{' '}
            <a href={BULLETINS_URL} target="_blank" rel="noopener">
              Avalanche bulletins
            </a>
          </>
        )}
      </p>
      <ul>
        {CLASSES.map(([from, text]) => (
          <li key={from} data-steep={from}>
            {text}
          </li>
        ))}
        {columns.some((column) => columnClass(column) === null) && (
          <li data-steep="none">No data</li>
        )}
      </ul>
    </div>
  )
}
