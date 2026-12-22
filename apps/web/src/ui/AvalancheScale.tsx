import { DANGER_WORDS, type DangerLevel } from '@ubac/map-engine'

/** Highest first, as on a mountain. */
const LEVELS = [5, 4, 3, 2, 1] as const

/** A level as the scale writes it: its colour, always with the number and the word (FR-003). */
export function DangerMark({ level }: { level: DangerLevel | undefined }) {
  return (
    <span className="danger">
      <span className="danger__swatch" data-level={level ?? 'none'} aria-hidden="true" />
      {level ? (
        <>
          <span className="danger__number">{level}</span> {DANGER_WORDS[level]}
        </>
      ) : (
        'No rating'
      )}
    </span>
  )
}

export function AvalancheScale() {
  return (
    <ul className="legend__list legend__scale">
      {LEVELS.map((level) => (
        <li key={level}>
          <DangerMark level={level} />
        </li>
      ))}
      <li>
        <span className="danger">
          <span className="danger__swatch" data-level="none" aria-hidden="true" />
          No bulletin
        </span>
      </li>
    </ul>
  )
}
