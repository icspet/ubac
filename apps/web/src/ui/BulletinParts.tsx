/** The pieces of a bulletin that the region card and the point card both show. */
import { bandLabel, type DangerRow, PERIOD_LABELS, type Problem } from '@ubac/map-engine'
import { useEffect, useState } from 'react'
import { AspectRose } from './AspectRose'
import { DangerMark } from './AvalancheScale'

/** The names of eaws-regions (CC0), fetched with their code the first time a bulletin is shown. */
export function useRegionNames() {
  const [names, setNames] = useState<Record<string, string>>()
  useEffect(() => {
    import('@ubac/map-engine/region-names').then(
      (module) => setNames(module.default as Record<string, string>),
      (error) => console.warn('Cannot load the region names:', error),
    )
  }, [])
  return (region: string) => names?.[region] ?? region
}

/** What a rose means, once per card: a full light disc must not read as an empty one. */
export function RoseKey() {
  return <p className="region-card__key">Light sectors: aspects named in the bulletin.</p>
}

export function DangerRows({ rows }: { rows: readonly DangerRow[] }) {
  return (
    <ul className="region-card__rows">
      {rows.map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the rows never reorder
        <li key={i}>
          <span className="region-card__band">
            {bandLabel(row.lower, row.upper)}
            {PERIOD_LABELS[row.period] && (
              <span className="region-card__when">{PERIOD_LABELS[row.period]}</span>
            )}
          </span>
          <DangerMark level={row.level} />
        </li>
      ))}
    </ul>
  )
}

export function ProblemList({ problems }: { problems: readonly Problem[] }) {
  return (
    <ul className="region-card__problems">
      {problems.map((problem, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the rows never reorder
        <li key={i}>
          <strong>{problem.name}</strong>
          {problem.aspects ? (
            <AspectRose aspects={problem.aspects} />
          ) : (
            <span>Aspects not given</span>
          )}
          <span>
            {bandLabel(problem.lower, problem.upper)}
            {PERIOD_LABELS[problem.period] && `, ${PERIOD_LABELS[problem.period].toLowerCase()}`}
          </span>
        </li>
      ))}
    </ul>
  )
}
