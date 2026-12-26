import { formatSlope } from '@ubac/map-engine'
import { type LineProfile, steepestColumn } from '@ubac/map-engine/profile'
import { formatDistance, formatKm } from './format'

const NONE = '–'

interface Props {
  profile: LineProfile
  /** The profile is of the line or trim before: none of its numbers is shown. */
  stale: boolean
  /** Reads the chart at a column, with its mark on the map. */
  onShow: (column: number) => void
}

/** The ground under the line in a few figures. What could not be read may be steeper: "≥". */
export function TerrainFigures({ profile, stale, onShow }: Props) {
  const { columns, missingTerrain, summary, terrain } = profile
  const steepest = steepestColumn(columns, 0, summary.distance)
  const over = (metres: number) => {
    if (missingTerrain && metres === 0) return 'No data for part'
    // Up to the next figure shown: never fewer metres than were read.
    const step = metres < 1000 ? 1 : 10
    const shown = formatDistance(Math.min(summary.distance, Math.ceil(metres / step) * step))
    return missingTerrain ? `≥ ${shown}` : shown
  }
  const share = (metres: number) => `${Math.floor((metres / summary.distance) * 100)}% of line`
  const { faces } = terrain
  const figures = [
    ['30° or more', over(terrain.over30)],
    ['35° or more', over(terrain.over35)],
    ['Main aspect', faces ? `${faces.aspect}, ${share(faces.metres)}` : NONE],
    [
      'Terrain data',
      missingTerrain ? share(Math.min(terrain.known, summary.distance * 0.99)) : 'Whole line',
    ],
  ]
  const show = () => onShow(columns.findIndex((column) => column.distance === steepest?.distance))
  return (
    <section className="terrain-figures" aria-label="Terrain under the line">
      <h3 className="profile__caption">Terrain under the line, estimated</h3>
      <dl className="profile__figures">
        {figures.map(([name, value]) => (
          <div key={name} className="profile__figure">
            <dt>{name}</dt>
            <dd>{stale ? NONE : value}</dd>
          </div>
        ))}
      </dl>
      {stale || steepest ? (
        <button type="button" className="profile__button" disabled={stale} onClick={show}>
          Steepest:{' '}
          {stale || !steepest
            ? NONE
            : `${steepest.incomplete ? '≥ ' : ''}${formatSlope(steepest.slope)}° at ${formatKm(steepest.distance)}`}
        </button>
      ) : (
        <p className="terrain-figures__none profile__text">
          Steepest: no data for part of the line.
        </p>
      )}
    </section>
  )
}
