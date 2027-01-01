import { formatReadingElevation } from '@ubac/map-engine'
import type { LineProfile } from '@ubac/map-engine/profile'
import { formatDistance } from '@ubac/map-engine/profile'

const NONE = '–'

interface Props {
  profile: LineProfile | null
  /** The profile is of the line or trim before: none of its numbers is shown. */
  stale: boolean
  /** The terrain could not be read at all. */
  broken: boolean
}

export const elevationFrom = ({ elevationSource }: LineProfile) =>
  `Elevation from the ${elevationSource === 'file' ? 'file' : 'terrain data'}`

export function LineFigures({ profile, stale, broken }: Props) {
  const current = stale ? null : profile
  const summary = current?.summary
  const metres = (value: number | null | undefined) =>
    value === null || value === undefined ? NONE : formatReadingElevation(value)
  const figures = [
    ['Distance', summary ? formatDistance(summary.distance) : NONE],
    ['Ascent', metres(summary?.ascent)],
    ['Descent', metres(summary?.descent)],
    ['Highest', metres(summary?.highest)],
    ['Lowest', metres(summary?.lowest)],
  ]
  return (
    <>
      <dl className="profile__figures" data-reading={current === null && !broken}>
        {figures.map(([name, value]) => (
          <div key={name} className="profile__figure">
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {/* A phone hides the first of the two for its room: while drawing, and in its sheet. */}
      <p className={broken ? 'profile__status' : 'profile__text'}>
        {current
          ? elevationFrom(current)
          : broken
            ? 'The terrain could not be read'
            : 'Reading terrain data'}
      </p>
    </>
  )
}
