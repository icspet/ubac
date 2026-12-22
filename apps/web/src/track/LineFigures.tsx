import { formatReadingElevation } from '@ubac/map-engine'
import type { LineProfile } from '@ubac/map-engine/profile'
import { formatDistance } from './format'

const NONE = '–'

export function LineFigures({ profile }: { profile: LineProfile | null }) {
  const summary = profile?.summary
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
      <dl className="profile__figures">
        {figures.map(([name, value]) => (
          <div key={name} className="profile__figure">
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="profile__text">
        {profile
          ? `Elevation from the ${profile.elevationSource === 'file' ? 'file' : 'terrain data'}`
          : 'Reading terrain data'}
      </p>
    </>
  )
}
