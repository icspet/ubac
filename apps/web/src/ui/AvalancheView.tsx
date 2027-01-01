import {
  BULLETIN_FILL,
  BULLETIN_GAPS,
  BULLETIN_NONE,
  BULLETIN_SOURCE,
  type Colours,
  type DangerLevel,
  formatDay,
  isLateInDay,
  paintedLevels,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { PHONE_LOWEST } from '../media'
import { AvalancheScale } from './AvalancheScale'
import { BULLETINS_URL, NOTES } from './avalancheCopy'
import { GlacierNote } from './GlacierNote'
import { LegendBox } from './LegendBox'
import { LoadingColours } from './LoadingColours'
import { RegionCard } from './RegionCard'
import { Segmented } from './Segmented'
import { unstopped } from './unstopped'
import { type Summary, useSummaries } from './useBulletin'
import { type Tapped, useBulletinMap } from './useBulletinMap'
import { useEscape } from './useEscape'
import { useMedia } from './useMedia'
import { useReveal } from './useReveal'
import { ViewPanel } from './ViewPanel'

/** Every bulletin layer with something to see: they come in together. */
const COLOURS: Colours = {
  source: BULLETIN_SOURCE,
  layers: [
    [BULLETIN_FILL, 'fill-opacity'],
    [BULLETIN_NONE, 'fill-opacity'],
    ['ubac-bulletin-very-high', 'fill-opacity'],
    ...BULLETIN_GAPS.map((layer) => [layer, 'fill-opacity'] as const),
    ['ubac-bulletin-line', 'line-opacity'],
    ['ubac-bulletin-number', 'text-opacity'],
    ['ubac-bulletin-missing', 'text-opacity'],
  ],
}

const NO_LEVELS: ReadonlyMap<string, DangerLevel> = new Map()

function levelsOf(summary: Summary): ReadonlyMap<string, DangerLevel> {
  if (summary.status !== 'ready') return NO_LEVELS
  return paintedLevels(summary.regions)
}

const ignore = () => {}

const DAYS = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
] as const

const EXPIRING = "Today's bulletins may have expired."

/** `late`: today is on the map in the afternoon, when what is painted may no longer be valid. */
function message(summary: Summary, levels: number, late: boolean, hasTomorrow: boolean) {
  switch (summary.status) {
    // Said beside the day, where the words move nothing.
    case 'loading':
      return ''
    case 'none':
      return 'No bulletin published for this day.'
    case 'error':
      return 'Cannot load the bulletins.'
    default:
      if (levels === 0) return 'No region has a bulletin on this day.'
      if (!late) return ''
      return hasTomorrow ? `${EXPIRING} Pick Tomorrow.` : `${EXPIRING} Check the official ones.`
  }
}

interface Props {
  map: MapLibreMap | null
  /** While a line is drawn a tap adds a point, so it opens no region. */
  drawing?: boolean
}

/** The legend and the card of the avalanche view. Nothing is asked for while it is not mounted. */
export function AvalancheView({ map, drawing = false }: Props) {
  const { now, asked, today, tomorrow, todaySummary, tomorrowSummary } = useSummaries()
  // The day itself, not "tomorrow": after midnight the same day stays on the map.
  const [picked, pick] = useState<string>()
  const hasTomorrow = tomorrowSummary.status === 'ready'
  const isTomorrow = picked === tomorrow && hasTomorrow
  const day = isTomorrow ? tomorrow : today
  const summary = isTomorrow ? tomorrowSummary : todaySummary
  const levels = useMemo(() => levelsOf(summary), [summary])
  const [tapped, setTapped] = useState<Tapped | null>(null)
  const late = !isTomorrow && isLateInDay(now)
  const { shapesFailed, pending, hadColours } = useBulletinMap(
    map,
    { day, levels, loading: summary.status === 'loading' },
    drawing ? ignore : setTapped,
  )
  const notice = (of: Summary, rated: number, afternoon: boolean) =>
    [shapesFailed && 'Cannot load the region shapes.', message(of, rated, afternoon, hasTomorrow)]
      .filter(Boolean)
      .join(' ')
  // What today has to say keeps its room where the legend scrolls: see `.legend__notice`.
  const todayNotice = notice(todaySummary, levelsOf(todaySummary).size, isLateInDay(now))
  const said = notice(summary, levels.size, late)
  // After the layers are on the map, which the hook above sees to.
  const waiting = summary.status === 'loading' || pending
  // The same ratings read again name the same colours.
  const painted = `${day} ${summary.status} ${[...levels].join()}`
  const colours = useReveal(map, COLOURS, { waiting, painted, stale: hadColours })
  // On a small phone held sideways the figures and the link scroll with the warning, under it, or
  // the danger sentences would leave the screen.
  const tiny = useMedia(PHONE_LOWEST)
  useEffect(() => {
    if (drawing) setTapped(null)
  }, [drawing])

  const close = useCallback(() => {
    setTapped(null)
    map?.getCanvas().focus()
  }, [map])

  useEscape(tapped !== null, close, 'window')

  const slots = {
    title: 'Avalanche danger',
    aside: formatDay(day),
    date: formatDay(day),
    // Shapes that failed are not coming: the line above says so.
    loading: (
      <LoadingColours
        state={shapesFailed ? 'shown' : waiting ? 'loading' : colours}
        loading="Loading"
        incomplete="Incomplete"
      />
    ),
    status: (
      <div className="legend__notice">
        {/* Always mounted, so screen readers announce the text when it is set or cleared. */}
        <p className="legend__status" role="status" {...unstopped(said)}>
          {said}
        </p>
        <p className="legend__status legend__status--room" aria-hidden="true">
          {todayNotice}
        </p>
      </div>
    ),
    warning: <GlacierNote map={map} view="avalanche" />,
    controls: hasTomorrow && (
      <Segmented
        className="day-pick"
        legend="Day"
        name="bulletin-day"
        options={DAYS}
        value={isTomorrow ? 'tomorrow' : 'today'}
        onChange={(id) => pick(id === 'tomorrow' ? tomorrow : today)}
      />
    ),
    strip: <AvalancheScale />,
    note: NOTES.map((note) => (
      // The space keeps the two apart where they run as one paragraph.
      <Fragment key={note}>
        <p className="legend__note">{note}</p>{' '}
      </Fragment>
    )),
    links: (
      <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
        Official bulletins
      </a>
    ),
  }

  return (
    <>
      <ViewPanel
        map={map}
        view="avalanche"
        label="Avalanche legend"
        data-card={tapped !== null}
        slots={slots}
        wide={(s) => {
          // One block, so that the notes can run as one paragraph.
          const figures = (
            <div>
              <div className="legend__head">
                <h2 className="legend__title">
                  {s.title}
                  <span className="legend__day">
                    {s.aside}
                    {s.loading}
                  </span>
                </h2>
                {s.controls}
              </div>
              {s.strip}
              {s.note}
            </div>
          )
          return (
            <>
              {/* First, and what scrolls: the legend hangs from its bottom, so nothing under this
                  box moves when it has more or less to say. */}
              <LegendBox>
                {s.status}
                {s.warning}
                {tiny && figures}
                {tiny && s.links}
              </LegendBox>
              {!tiny && figures}
              {!tiny && s.links}
            </>
          )
        }}
      />
      {tapped && (
        <RegionCard
          map={map}
          tapped={tapped}
          day={day}
          now={now}
          asked={asked}
          summary={summary}
          onClose={close}
        />
      )}
    </>
  )
}
