import { formatSlope } from '@ubac/map-engine'
import { type LineProfile, steepestColumn } from '@ubac/map-engine/profile'
import { formatDistance, formatKm } from './format'

interface Props {
  profile: LineProfile
  /** Reads the chart at a column, with its mark on the map. */
  onShow: (column: number) => void
}

/** The ground under the line in a few figures. What could not be read may be steeper: "≥". */
export function TerrainFigures({ profile, onShow }: Props) {
  const { columns, missingTerrain, summary, terrain } = profile
  const steepest = steepestColumn(columns, 0, summary.distance)
  const over = (metres: number) => {
    if (missingTerrain && metres === 0) return 'No data for part'
    // A stretch of centimetres is not none.
    const shown = formatDistance(metres > 0 ? Math.max(1, metres) : 0)
    return missingTerrain ? `≥ ${shown}` : shown
  }
  const read = Math.floor((terrain.known / summary.distance) * 100)
  const show = () => onShow(columns.findIndex((column) => column.distance === steepest?.distance))
  return (
    <section className="terrain-figures" aria-label="Terrain under the line">
      <h3 className="profile__caption">Terrain under the line, estimated</h3>
      <dl className="profile__figures">
        <div className="profile__figure">
          <dt>30° or more</dt>
          <dd>{over(terrain.over30)}</dd>
        </div>
        <div className="profile__figure">
          <dt>35° or more</dt>
          <dd>{over(terrain.over35)}</dd>
        </div>
        <div className="profile__figure">
          <dt>Mostly faces</dt>
          <dd>
            {terrain.faces
              ? `${terrain.faces.aspect}, ${Math.round(terrain.faces.share * 100)}%`
              : '–'}
          </dd>
        </div>
        <div className="profile__figure">
          <dt>Terrain data</dt>
          <dd>{missingTerrain ? `${Math.min(99, read)}% of line` : 'Whole line'}</dd>
        </div>
      </dl>
      {steepest ? (
        <button type="button" className="profile__button" onClick={show}>
          Steepest: {steepest.incomplete && '≥ '}
          {formatSlope(steepest.slope)}° at {formatKm(steepest.distance)}
        </button>
      ) : (
        <p className="profile__text">Steepest: no data for part of the line.</p>
      )}
    </section>
  )
}
