import {
  ASPECT_MARGIN_DEG,
  bandLabel,
  doubtText,
  ELEVATION_MARGIN_M,
  NEWER_MAY_BE_OUT,
  NOT_ZERO_DANGER,
  type PointGroup,
  type PointRow,
  type PointSource,
  type PointView,
  pointView,
  problemsText,
  quietProblem,
  SERVICES,
  STILL,
  serviceOf,
  setCredit,
  validityText,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect } from 'react'
import { AspectRose } from './AspectRose'
import { DangerMark } from './AvalancheScale'
import { BULLETINS_URL } from './avalancheCopy'
import { DangerRows, ProblemList, RoseKey, useRegionNames } from './BulletinParts'
import { FocusKept } from './FocusKept'
import { Icon } from './Icon'
import { Info } from './Info'
import { placeDetail } from './placeDetail'
import { type PointBulletin, usePointBulletin } from './useBulletin'
import { BULLETIN_CREDIT } from './useBulletinMap'

const SCOPE = 'Whole region, not this slope'
/** Beside “Try again” there is less room, and no line may be cut. */
const SHORT_SCOPE = 'Region, not this slope'
const LINK = 'Official bulletin'

interface Props {
  map: MapLibreMap | null
  point: { lat: number; lng: number }
  elevation: number
  /** NaN where the ground faces nowhere. */
  aspect: number
  /** A button of the line goes away with the focus on it: the focus has to go somewhere. */
  onFocusLost: () => void
}

type Ready = Extract<PointBulletin, { status: 'ready' }>
type Summary = 'ready' | 'none' | 'error'

const summaryOf = ({ summary }: Ready): Summary =>
  summary.status === 'loading' ? 'error' : summary.status

const sourcesOf = ({ summary, regions }: Ready): PointSource[] =>
  regions.map(({ region, service, detail, summary: ofNextDay }) => {
    const ratings = ofNextDay ?? summary
    return {
      region,
      service: (service && SERVICES[service]?.name) || region,
      rating: ratings.status === 'ready' ? ratings.regions.get(region) : undefined,
      ...(detail?.status === 'ready'
        ? { status: 'ready', bulletin: detail.bulletin }
        : detail?.status === 'error'
          ? { status: detail.unreadable ? 'unreadable' : 'failed' }
          : { status: detail ? 'missing' : 'level-only' }),
    }
  })

function urlOf(group: PointGroup) {
  const service = serviceOf(group.regions[0] ?? '')
  return group.bulletin?.source.url ?? (service && SERVICES[service]?.url) ?? BULLETINS_URL
}

/**
 * The official avalanche danger where a point is, with the rest behind an "i" (spec 014). Each
 * level is the way to its official bulletin, with its validity and service (spec 007, FR-006).
 * The line keeps one size from the start, so that its arrival moves nothing.
 */
export function PointDanger({ map, point, elevation, aspect, onFocusLost }: Props) {
  const { key, today, bulletin, now, retry } = usePointBulletin(point)
  const nameOf = useRegionNames()
  const ready = bulletin.status === 'ready' ? bulletin : null
  const summary = ready ? summaryOf(ready) : 'error'
  const dated = { day: today, now }
  const view = ready
    ? pointView({ sources: sourcesOf(ready), summary, elevation, aspect, ...dated })
    : null
  // Its sources are in the map attribution too, for as long as it is on the card.
  const credited = view !== null
  useEffect(() => {
    if (!map || !credited) return
    setCredit(map, 'bulletin', BULLETIN_CREDIT)
    return () => setCredit(map, 'bulletin')
  }, [map, credited])

  const [first] = view?.groups ?? []
  const names = (group: PointGroup) => group.regions.map(nameOf).join(' / ')
  const region = first ? names(first) : 'Avalanche danger'
  const title = view?.expired ? `Expired: ${region}` : region
  // Every way of having no level has its own words (spec 014, US2).
  const words =
    bulletin.status === 'loading'
      ? 'Loading bulletin'
      : bulletin.status === 'failed'
        ? 'Bulletin did not load'
        : bulletin.status === 'outside'
          ? 'No bulletin region here'
          : view?.words
  const rows = view?.rows ?? []
  const url = first ? urlOf(first) : BULLETINS_URL
  const canRetry = bulletin.status === 'failed' || view?.canRetry === true
  const retryButton = canRetry && (
    <button
      type="button"
      className="retry-button"
      aria-label="Try again, avalanche bulletin"
      onClick={() => {
        onFocusLost()
        retry()
      }}
    >
      Try again
    </button>
  )

  return (
    <div className="point-danger" data-rows={rows.length}>
      <div className="point-danger__text">
        <span className="point-danger__label">{title}</span>
        {rows.length > 0 ? (
          <>
            <span>{canRetry ? SHORT_SCOPE : SCOPE}</span>
            <span>{view?.note}</span>
          </>
        ) : (
          <>
            <span className="point-danger__words">{words}</span>
            <span>
              {bulletin.status === 'outside'
                ? 'That does not mean no danger.'
                : view?.expired && first
                  ? validityText(first, dated)
                  : ''}
            </span>
            <span>{view?.note}</span>
          </>
        )}
      </div>
      {rows.length > 0 && view && (
        <>
          <div className="point-danger__actions">
            {retryButton}
            <FocusKept key={key} onLost={onFocusLost}>
              <Info label="Avalanche bulletin details" place={placeDetail}>
                <Detail view={view} dated={dated} names={names} />
              </Info>
            </FocusKept>
          </div>
          <div className="point-danger__entries">
            {rows.map((row, i) => (
              <Entry
                // biome-ignore lint/suspicious/noArrayIndexKey: the rows never reorder
                key={i}
                row={row}
                region={row.repeated ? names(row.group) : ''}
              />
            ))}
          </div>
          <p className="point-danger__problems">{view.problems}</p>
        </>
      )}
      {rows.length === 0 && (
        <div className="point-danger__entries point-danger__entries--none">
          <a
            className="point-danger__link"
            href={url}
            target="_blank"
            rel="noopener"
            aria-label={LINK}
          >
            <Icon name="open" />
            Bulletin
          </a>
          {retryButton}
        </div>
      )}
    </div>
  )
}

/** One level with its validity and service, all of it the link to the official bulletin. */
function Entry({ row, region }: { row: PointRow; region: string }) {
  const who = region ? `${region}, ${row.who}` : row.who
  return (
    <a className="point-danger__entry" href={urlOf(row.group)} target="_blank" rel="noopener">
      <span className="point-danger__level">{row.words ?? <DangerMark level={row.level} />}</span>
      <span className="point-danger__when">
        {row.when}
        <Icon name="open" />
      </span>
      <span className="point-danger__who">{row.mark ? `${row.mark}, ${who}` : who}</span>
      <span className="visually-hidden">{LINK}</span>
    </a>
  )
}

const PERIODS = { all_day: 'All day', earlier: 'Earlier in the day', later: 'Later in the day' }

interface DetailProps {
  view: PointView
  dated: { day: string; now: Date }
  names: (group: PointGroup) => string
}

/** Every published row and problem of the regions of the point, with those of the point first. */
function Detail({ view, dated, names }: DetailProps) {
  return (
    <>
      {view.groups.map((group) => (
        <Group key={group.regions[0]} group={group} dated={dated} name={names(group)} />
      ))}
      <p className="region-card__note">
        The bulletin is for a whole region, not for this slope. Rows within {ELEVATION_MARGIN_M} m
        and aspects within {ASPECT_MARGIN_DEG}° of the point count too. {NOT_ZERO_DANGER} Read from
        avalanche.report.
      </p>
    </>
  )
}

function Group({
  group,
  dated,
  name,
}: Pick<DetailProps, 'dated'> & { group: PointGroup; name: string }) {
  const { bulletin, periods, problems, status } = group
  return (
    <section className="point-danger__group">
      <h2 className="point-danger__region">{name}</h2>
      <p className="region-card__text">{validityText(group, dated)}</p>
      {group.expired && <p className="region-card__alert">{NEWER_MAY_BE_OUT}</p>}
      {periods.length > 0 && (
        <>
          <h3 className="region-card__label">At this point</h3>
          <ul className="region-card__rows">
            {periods.map((period) => (
              <li key={period.period}>
                <span className="region-card__band">
                  {PERIODS[period.period]}
                  {period.band && (
                    <span className="region-card__when">
                      {bandLabel(period.band.lower, period.band.upper)}
                    </span>
                  )}
                  {period.doubts.map((doubt) => (
                    <span key={doubt} className="region-card__when">
                      {doubtText(doubt)}
                    </span>
                  ))}
                </span>
                <DangerMark level={period.level} />
              </li>
            ))}
          </ul>
        </>
      )}
      {bulletin ? (
        <>
          <h3 className="region-card__label">Problems at this height and aspect</h3>
          {problems?.length ? (
            <>
              <RoseKey />
              <ProblemList problems={problems} />
              {quietProblem(problems) && <p className="region-card__text">{STILL}</p>}
            </>
          ) : (
            <p className="region-card__text">{problemsText(bulletin, problems)}</p>
          )}
          <h3 className="region-card__label">Danger by elevation, whole region</h3>
          {bulletin.danger ? (
            <DangerRows rows={bulletin.danger} />
          ) : (
            <p className="region-card__text">
              The danger by elevation cannot be read here. Read the official bulletin.
            </p>
          )}
          {/* Not twice, when they are all the point's own. */}
          {bulletin.problems && bulletin.problems.length > (problems?.length ?? 0) && (
            <>
              <h3 className="region-card__label">All avalanche problems</h3>
              <ProblemList problems={bulletin.problems} />
            </>
          )}
          {bulletin.aspects && (
            <>
              <h3 className="region-card__label">Prone aspects, whole region</h3>
              <RoseKey />
              <AspectRose aspects={bulletin.aspects} />
            </>
          )}
        </>
      ) : (
        <p className="region-card__text">
          {status === 'level-only'
            ? 'Only the level is given here. Read the official bulletin for the rest.'
            : 'Rows and problems are not available here. Read the official bulletin.'}
        </p>
      )}
      <a className="legend__link" href={urlOf(group)} target="_blank" rel="noopener">
        {LINK}
        <span className="visually-hidden">: {name}</span>
      </a>
    </section>
  )
}
