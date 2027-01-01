import {
  DANGER_WORDS,
  type DangerLevel,
  formatDay,
  formatValidity,
  hasReadableFile,
  paintedRating,
  type RegionRating,
  SERVICES,
  secondRegions,
  serviceOf,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { PHONE_UPRIGHT } from '../media'
import { AspectRose } from './AspectRose'
import { DangerMark } from './AvalancheScale'
import { BULLETINS_URL, NOTES } from './avalancheCopy'
import { DangerRows, ProblemList, RoseKey, useRegionNames } from './BulletinParts'
import { GlacierNote } from './GlacierNote'
import { Icon } from './Icon'
import { glacierHeight, regionHeight } from './publishHeight'
import { SheetHandle } from './SheetHandle'
import { LineWarning } from './SheetTabs'
import { type Detail, type Summary, useDetail } from './useBulletin'
import type { Tapped } from './useBulletinMap'
import { useMedia } from './useMedia'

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

function serviceName(region: string) {
  const service = serviceOf(region)
  return service ? SERVICES[service]?.name : undefined
}

interface Props {
  map: MapLibreMap | null
  tapped: Tapped
  day: string
  now: Date
  /** When the summary was asked for: the bulletin must not be older. */
  asked: number
  summary: Summary
  onClose: () => void
}

export function RegionCard({ map, tapped, day, now, asked, summary, onClose }: Props) {
  const { region } = tapped
  // Those the painted level is compared with, and any other under the tap.
  const others = [...new Set([...secondRegions(region), ...tapped.others])]
  const service = serviceOf(region)
  const info = service ? SERVICES[service] : undefined
  const readable = service !== undefined && hasReadableFile(service)
  const detail = useDetail(day, region, readable ? service : undefined, asked)
  const name = useRegionNames()(region)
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

  // On a phone held upright it is on top of the card, which hangs from the bottom.
  const upright = useMedia(PHONE_UPRIGHT)
  // Where this card stands in the legend's place, it says the legend's crevasse warning.
  const glacierNote = (
    <div ref={glacierHeight} className="region-card__glacier">
      <GlacierNote map={map} view="avalanche" />
    </div>
  )

  return (
    <section
      ref={regionHeight}
      className="region-card surface"
      aria-label="Region bulletin"
      data-sheet
    >
      <header className="region-card__head">
        {/* The level, how long it is valid and every alert stay. */}
        <SheetHandle name="region" onClose={onClose} />
        {upright && glacierNote}
        <div>
          <h2 className="region-card__name">{name}</h2>
          <p className="region-card__source">
            {bulletin?.source.name ?? info?.name ?? region}, read from avalanche.report
          </p>
        </div>
        <button
          type="button"
          ref={close}
          className="region-card__close icon-button"
          aria-label="Close region bulletin"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {/* It scrolls, so the keyboard has to reach it. */}
      <section
        className="region-card__body"
        aria-label="Bulletin details"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus
        tabIndex={0}
        data-sheet-gives
      >
        <Headline summary={summary} level={painted?.level} day={day} by={paintedBy} />
        {paintedBy && (
          <p className="region-card__alert" data-sheet-keeps>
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
        {painted?.level === 1 && (
          <p className="region-card__alert" data-sheet-keeps>
            {NOTES[1]}
          </p>
        )}
        {bulletin &&
          (expired && bulletin.validTo ? (
            <p className="region-card__alert" data-sheet-keeps>
              {validityOf}Expired. Was valid until {formatValidity(bulletin.validTo)}.
            </p>
          ) : (
            <p className="region-card__text" data-sheet-keeps>
              {validityOf}
              {bulletin.validTo
                ? `Valid until ${formatValidity(bulletin.validTo)} (Central European time).`
                : 'Validity not given. Check the official bulletin.'}
            </p>
          ))}
        {bulletin && paintedBy && (
          <p className="region-card__text" data-sheet-keeps>
            {paintedBy}: {NO_VALIDITY.toLowerCase()}
          </p>
        )}
        {differ && (
          <p className="region-card__alert" data-sheet-keeps>
            The day summary and this bulletin differ. Check the official bulletin.
          </p>
        )}
        {!upright && glacierNote}
        {others.map((other) => (
          <SecondService key={other} region={other} summary={summary} />
        ))}

        {!readable && (
          <>
            <Variants rating={rating} />
            <p className="region-card__text" data-sheet-keeps>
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
              <DangerRows rows={bulletin.danger} />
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
              <ProblemList problems={bulletin.problems} />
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

        {NOTES.map((note) => (
          <p key={note} className="region-card__note">
            {note}
          </p>
        ))}
        <LineWarning />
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

const Loading = () => (
  <p className="region-card__text" data-sheet-keeps>
    Loading
  </p>
)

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
  if (summary.status === 'loading') return <Loading />
  if (!level) {
    return (
      <p className="region-card__headline" data-sheet-keeps>
        <span className="danger">
          <span className="danger__swatch" data-level="none" aria-hidden="true" />
          {summary.status === 'error' ? 'Cannot load the bulletins' : 'No bulletin'}
        </span>
      </p>
    )
  }
  return (
    <p className="region-card__headline" data-sheet-keeps>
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
  if (detail.status === 'loading') return <Loading />
  return (
    <>
      <p className="region-card__text" data-sheet-keeps>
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
  const name = useRegionNames()(region)
  const service = serviceOf(region)
  const info = service ? SERVICES[service] : undefined
  const level = summary.status === 'ready' ? summary.regions.get(region)?.level : undefined
  if (!info || !level) return null
  return (
    <p className="region-card__alert" data-sheet-keeps>
      <a href={info.url} target="_blank" rel="noopener">
        {info.name}
      </a>{' '}
      ({name}) covers part or all of this region: <span className="danger__number">{level}</span>,{' '}
      {DANGER_WORDS[level]}.
    </p>
  )
}
