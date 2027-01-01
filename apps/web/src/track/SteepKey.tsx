import type { ReactNode } from 'react'
import { BULLETINS_URL } from '../ui/avalancheCopy'
import { COARSE_NOTE, SLOPE_NOTE } from '../ui/filterNote'

const CLASSES = [
  [0, 'Under 30°'],
  [30, '30°'],
  [35, '35°'],
  [40, '40°'],
  [45, '45°'],
] as const

interface Props {
  /** The line is being read again, and has no marks: kept for its height, as the charts are. */
  stale: boolean
  coarse: boolean
  /** The "i" with the sources. Without one they are in the details under the key, with the link. */
  info?: ReactNode
}

/** What the colours of the line on the map are, and what slope is not: outside what scrolls. */
export function SteepKey({ stale, coarse, info }: Props) {
  return (
    <div className="steep-key" data-stale={stale}>
      <p className="profile__text">
        Colours: estimated slope. <span>{SLOPE_NOTE}</span>{' '}
        {info && (
          <a href={BULLETINS_URL} target="_blank" rel="noopener">
            Avalanche bulletins
          </a>
        )}
      </p>
      {info}
      <ul>
        {CLASSES.map(([from, text]) => (
          <li key={from} data-steep={from}>
            {text}
          </li>
        ))}
        {/* Always: a row that came and went would move the trim under the finger. */}
        <li data-steep="none">No data</li>
      </ul>
      {coarse && <p className="profile__text">{COARSE_NOTE}</p>}
    </div>
  )
}
