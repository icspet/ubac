import {
  bandLabel,
  DANGER_WORDS,
  type DangerLevel,
  formatDay,
  formatValidity,
  hasReadableFile,
  PERIOD_LABELS,
  paintedRating,
  type RegionRating,
  SERVICES,
  secondRegions,
  serviceOf,
} from '@ubac/map-engine'
import { useEffect, useRef, useState } from 'react'
import { AspectRose } from './AspectRose'
import { DangerMark } from './AvalancheScale'
import { BULLETINS_URL, NOTES } from './avalancheCopy'
import { type Detail, type Summary, useDetail } from './useBulletin'
import type { Tapped } from './useBulletinMap'

const NO_VALIDITY = 'Validity not shown here.'

const VARIANTS: Record<string, string> = {
  high: 'Upper elevations',
  low: 'Lower elevations',
  am: 'Morning',
  pm: 'Afternoon',
}

/** `high:am` as "Upper elevations, morning". */
const variantLabel = (key: string) =>
  key
    .split(':')
    .map((part, i) => (i === 0 ? VARIANTS[part] : VARIANTS[part]?.toLowerCase()))
    .join(', ')

/** The names of eaws-regions (CC0), fetched with the card's code the first time it opens. */
function useRegionName(region: string) {
  const [names, setNames] = useState<Record<string, string>>()
  useEffect(() => {
    import('@ubac/map-engine/region-names').then(
      (module) => setNames(module.default as Record<string, string>),
      (error) => console.warn('Cannot load the region names:', error),
    )
  }, [])
  return names?.[region] ?? region
}

function serviceName(region: string) {
  const service = serviceOf(region)
  return service ? SERVICES[service]?.name : undefined
}

interface Props {
  tapped: Tapped
  day: string
  now: Date
  /** When the summary was asked for: the bulletin must not be older. */
  asked: number
  summary: Summary
  onClose: () => void
}

export function RegionCard({ tapped, day, now, asked, summary, onClose }: Props) {
  const { region } = tapped
  // Those the painted level is compared with, and any other under the tap.
  const others = [...new Set([...secondRegions(region), ...tapped.others])]
  const service = serviceOf(region)
  const info = service ? SERVICES[service] : undefined
  const readable = service !== undefined && hasReadableFile(service)
  const detail = useDetail(day, region, readable ? service : undefined, asked)
  const name = useRegionName(region)
  const rating = summary.status === 'ready' ? summary.regions.get(region) : undefined
  const painted = summary.status === 'ready' ? paintedRating(summary.regions, region) : undefined
  const paintedBy = painted && painted.from !== region ? serviceName(painted.from) : undefined
  const bulletin = readable && detail.status === 'ready' ? detail.bulletin : undefined
  const expired = bulletin?.validTo !== undefined && bulletin.validTo < now
  // The level above is of the second service: say whose validity follows.
  const validityOf = paintedBy ? `${info?.name ?? region}: ` : ''
  const close = useRef<HTMLButtonElement>(null)

  // Focus follows each region opened, so that the keyboard and a screen reader land in the card.
  useEffect(() => {
    void region
    close.current?.focus({ preventScroll: true })
  }, [region])

  // The row the bulletin rates highest, to say when it is not what the map paints.
  const bulletinMax = Math.max(0, ...(bulletin?.danger ?? []).map((row) => row.level ?? 0))
  const differ = bulletinMax > 0 && bulletinMax !== (rating?.level ?? 0)
  const problemRoses = bulletin?.problems?.some((problem) => problem.aspects) ?? false

  return (
    <section className="region-card surface" aria-label="Region bulletin">
      <header className="region-card__head">
        <div>
          <h2 className="region-card__name">{name}</h2>
          <p className="region-card__source">
            {bulletin?.source.name ?? info?.name ?? region}, read from avalanche.report
          </p>
        </div>
        <button
          type="button"
          ref={close}
          className="region-card__close"
          aria-label="Close region bulletin"
          onClick={onClose}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              d="M3 3l10 10M13 3L3 13"
              stroke="currentColor"
              strokeWidth="1.75"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>
      {/* It scrolls, so the keyboard has to reach it. */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus */}
      <section className="region-card__body" aria-label="Bulletin details" tabIndex={0}>
        <Headline summary={summary} level={painted?.level} day={day} by={paintedBy} />
        {paintedBy && (
          <p className="region-card__alert">
            {info?.name ?? region}:{' '}
            {rating?.level ? (
              <>
                <span className="danger__number">{rating.level}</span>, {DANGER_WORDS[rating.level]}
              </>
            ) : (
              'No bulletin'
            )}
            . The map shows the highest.
          </p>
        )}
        {/* Said where it matters most, without scrolling (FR-006). */}
        {painted?.level === 1 && <p className="region-card__alert">{NOTES[1]}</p>}
        {bulletin &&
          (expired && bulletin.validTo ? (
            <p className="region-card__alert">
              {validityOf}Expired. Was valid until {formatValidity(bulletin.validTo)}.
            </p>
          ) : (
            <p className="region-card__text">
              {validityOf}
              {bulletin.validTo
                ? `Valid until ${formatValidity(bulletin.validTo)} (Central European time).`
                : 'Validity not given. Check the official bulletin.'}
            </p>
          ))}
        {bulletin && paintedBy && (
          <p className="region-card__text">
            {paintedBy}: {NO_VALIDITY.toLowerCase()}
          </p>
        )}
        {differ && (
          <p className="region-card__alert">
            The day summary and this bulletin differ. Check the official bulletin.
          </p>
        )}

        {!readable && (
          <>
            <Variants rating={rating} />
            <p className="region-card__text">
              Only the level is shown here. {NO_VALIDITY} Read the official bulletin for elevations,
              aspects and problems.
            </p>
          </>
        )}
        {readable && detail.status !== 'ready' && <Unread detail={detail} rating={rating} />}
        {bulletin && (
          <>
            <h3 className="region-card__label">Danger by elevation</h3>
            {bulletin.danger ? (
              <ul className="region-card__rows">
                {bulletin.danger.map((row, i) => (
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
            ) : (
              <>
                <p className="region-card__text">
                  The danger by elevation cannot be read here. Read the official bulletin.
                </p>
                <Variants rating={rating} />
              </>
            )}

            <h3 className="region-card__label">Avalanche problems</h3>
            {problemRoses && <RoseKey />}
            {bulletin.problems === null ? (
              <p className="region-card__text">
                The problems cannot be read here. Read the official bulletin.
              </p>
            ) : bulletin.problems.length === 0 ? (
              <p className="region-card__text">
                No avalanche problems listed here. Read the official bulletin.
              </p>
            ) : (
              <ul className="region-card__problems">
                {bulletin.problems.map((problem, i) => (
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
                      {PERIOD_LABELS[problem.period] &&
                        `, ${PERIOD_LABELS[problem.period].toLowerCase()}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {bulletin.aspects === null && (
              <p className="region-card__text">
                The prone aspects cannot be read here. Read the official bulletin.
              </p>
            )}
            {bulletin.aspects && (
              <>
                <p className="region-card__text">Prone aspects, whole region</p>
                {!problemRoses && <RoseKey />}
                <AspectRose aspects={bulletin.aspects} />
              </>
            )}
          </>
        )}

        {others.map((other) => (
          <SecondService key={other} region={other} summary={summary} />
        ))}

        {NOTES.map((note) => (
          <p key={note} className="region-card__note">
            {note}
          </p>
        ))}
      </section>
      {/* Outside the part that scrolls: the way to the official bulletin is never cut. */}
      <a
        className="legend__link region-card__link"
        href={bulletin?.source.url ?? info?.url ?? BULLETINS_URL}
        target="_blank"
        rel="noopener"
      >
        Official bulletin
      </a>
    </section>
  )
}

/** What a rose means, once per card: a full light disc must not read as an empty one. */
function RoseKey() {
  return <p className="region-card__key">Light sectors: aspects named in the bulletin.</p>
}

function Headline({
  summary,
  level,
  day,
  by,
}: {
  summary: Summary
  level: DangerLevel | undefined
  day: string
  /** The second service, when the level is its own. */
  by: string | undefined
}) {
  if (summary.status === 'loading') return <p className="region-card__text">Loading</p>
  if (!level) {
    return (
      <p className="region-card__headline">
        <span className="danger">
          <span className="danger__swatch" data-level="none" aria-hidden="true" />
          {summary.status === 'error' ? 'Cannot load the bulletins' : 'No bulletin'}
        </span>
      </p>
    )
  }
  return (
    <p className="region-card__headline">
      <span className="danger">
        <span className="danger__swatch" data-level={level} aria-hidden="true" />
        <span className="danger__number">{level}</span> {DANGER_WORDS[level]}
      </span>
      <span className="region-card__when">
        Highest of {formatDay(day)}
        {by && `, from ${by}`}
      </span>
    </p>
  )
}

/** What the day summary gives per elevation half and time of day, when the file is not read. */
function Variants({ rating }: { rating: RegionRating | undefined }) {
  const entries = Object.entries(rating?.level ? rating.variants : {}).filter(([key]) =>
    key.split(':').every((part) => part in VARIANTS),
  )
  // Only worth showing when they are not all the headline.
  if (entries.every(([, level]) => level === rating?.level)) return null
  return (
    <ul className="region-card__rows">
      {entries.map(([key, level]) => (
        <li key={key}>
          <span className="region-card__band">{variantLabel(key)}</span>
          <DangerMark level={level} />
        </li>
      ))}
    </ul>
  )
}

function Unread({ detail, rating }: { detail: Detail; rating: RegionRating | undefined }) {
  if (detail.status === 'loading') return <p className="region-card__text">Loading</p>
  return (
    <>
      <p className="region-card__text">
        {detail.status === 'error'
          ? 'Cannot load this bulletin.'
          : 'No bulletin file for this region on this day.'}{' '}
        {NO_VALIDITY} Read the official bulletin.
      </p>
      <Variants rating={rating} />
    </>
  )
}

function SecondService({ region, summary }: { region: string; summary: Summary }) {
  const name = useRegionName(region)
  const service = serviceOf(region)
  const info = service ? SERVICES[service] : undefined
  const level = summary.status === 'ready' ? summary.regions.get(region)?.level : undefined
  if (!info || !level) return null
  return (
    <p className="region-card__alert">
      <a href={info.url} target="_blank" rel="noopener">
        {info.name}
      </a>{' '}
      ({name}) covers part or all of this region: <span className="danger__number">{level}</span>,{' '}
      {DANGER_WORDS[level]}.
    </p>
  )
}
