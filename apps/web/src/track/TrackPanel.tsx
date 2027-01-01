import { SLOPE_LAYER } from '@ubac/map-engine'
import { type ProfileColumn, SAMPLE_STEP, type Trim } from '@ubac/map-engine/profile'
import {
  curveLines,
  GPX_MAX_DEVIATION,
  gpxFileName,
  hasElevation,
  linesOfColumns,
  removeTrack,
  showTrack,
  steepMarks,
  TRACK_SOURCE,
  trimLines,
} from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { PHONE_UPRIGHT, ROOMY } from '../media'
import { BULLETINS_URL } from '../ui/avalancheCopy'
import {
  BULLETINS_NOTE,
  COARSE_NOTE,
  FILTER_NOTE,
  LINE_WARNING,
  longLineNote,
  PATHS_NOTE,
  RECORDED_NOTE,
  SHARED_NOTE,
  SIMPLIFIED_NOTE,
  SKETCH_NOTE,
  SLOPE_NOTE,
  STEEP_FACES_NOTE,
} from '../ui/filterNote'
import { Icon } from '../ui/Icon'
import { Info } from '../ui/Info'
import { LazyPart } from '../ui/lazyPart'
import { publishHeight } from '../ui/publishHeight'
import { useMedia } from '../ui/useMedia'
import { ViewSheet } from '../ui/ViewSheet'
import type { VideoLine } from '../video/record'
import { ExportButton } from './ExportButton'
import { frameLine } from './frameLine'
import { elevationFrom, LineFigures } from './LineFigures'
import { LineProfileView } from './LineProfileView'
import { placeChartInfo } from './placeChartInfo'
import { ShareLink } from './ShareLink'
import { SteepKey } from './SteepKey'
import { TrimControls } from './TrimControls'
import type { OpenedTrack } from './trackCode'
import { useLineProfile } from './useLineProfile'
import { useTopView } from './useTopView'
import { writeInWorker } from './writeInWorker'

const loadVideoDialog = () => import('../video/VideoDialog')

interface Props {
  /** A terrain filter is set: on a phone its note is said here, where its panel has no room. */
  filtered?: boolean | undefined
  /** No slope colours on the line: among danger levels they would read as one of them, and the panel
      of the filter can take the place of the one that explains them. */
  plain?: boolean | undefined
  map: MapLibreMap | null
  track: OpenedTrack
  onRemove: () => void
  onFail: () => void
  /** Set for a line drawn by hand: no file to frame, trim or quote. */
  /** `moving`: a point is being dragged, and the line on the map is ahead of the figures. */
  drawn?: {
    points: number
    tools: ReactNode
    undrawn: boolean
    moving: boolean
    /** What is said of the paths, and how to ask for them again when they could not be read. */
    notice: string
    onRetry: (() => void) | undefined
    warning: string | undefined
  }
}

const UNTRIMMED: Trim = { start: 0, end: 0 }
const NO_COLUMNS: readonly ProfileColumn[] = []
const TERRAIN_PARTLY = 'Some terrain data could not be loaded: the GPX has no elevation there.'
const TERRAIN_UNREAD = 'The terrain data could not be read: the GPX has no elevation.'

export function TrackPanel(props: Props) {
  const { map, track, onRemove, onFail, drawn, filtered, plain } = props
  const isDrawn = drawn !== undefined
  const { shared } = track
  // Drawn by hand, here or where the link was made.
  const sketched = isDrawn || shared?.drawn === true
  const pathsNote = drawn ? drawn.warning : shared?.paths ? PATHS_NOTE : undefined
  const simplifiedNote = shared?.simplified ? SIMPLIFIED_NOTE : undefined
  // A file's line never changes while its panel is up; a drawn one does, and is never framed.
  const file = useRef(track)
  const panel = useRef<HTMLElement>(null)
  const failed = useRef(onFail)
  failed.current = onFail

  // A phone held upright has it in the sheet at its foot, where the charts are under the rest.
  const upright = useMedia(PHONE_UPRIGHT)
  const [open, setOpen] = useState(() => window.matchMedia(ROOMY).matches)
  const [trim, setTrim] = useState(UNTRIMMED)
  const profile = useLineProfile(track.lines, trim)
  // Not the profile's own: what is trimmed leaves the map without waiting for the terrain.
  const lines = useMemo(() => trimLines(track.lines, trim.start, trim.end), [track, trim])
  // A file's line is drawn as a soft curve, never far from it; its figures are the file's. A drawn
  // line comes as its curve, and is measured along it.
  const shape = useMemo(
    () => (sketched ? lines : curveLines(lines, GPX_MAX_DEVIATION)),
    [lines, sketched],
  )
  const latest = useRef(shape)
  latest.current = shape
  const moving = drawn?.moving === true
  const stale = profile.stale || moving
  // Of the line as it is now, or none: marks of the line before would leave out a steep stretch.
  const columns = profile.profile?.columns ?? NO_COLUMNS
  // The key is there before the terrain is read: the line is framed clear of the panel as it is then.
  const reading = profile.profile === null && !profile.broken
  const keyed = !plain && (profile.profile === null || columns.length > 0)
  // A line that could not be read has no columns, and is marked as no data from end to end.
  const marked = keyed && !stale && !reading
  const marks = useMemo(
    () => (marked ? steepMarks(shape, lines, columns) : undefined),
    [marked, columns, shape, lines],
  )
  // A file's line has been drawn, and what changes from here on is drawn over it.
  const [drawnOnce, setDrawnOnce] = useState(false)
  const reframe = useRef<() => void>(() => {})
  const charts = useRef<HTMLDivElement>(null)

  // The attribution and the phone legend make room for the panel by its height (TrackPanel.css).
  useEffect(
    () => (upright ? undefined : publishHeight('--track-panel-height')(panel.current)),
    [upright],
  )

  // The line is on the map while this panel is on the page. A file's line is framed once drawn.
  useEffect(() => {
    if (!map) return
    const abort = new AbortController()
    const frame = () => {
      const { lines, uphill } = file.current
      const element = panel.current
      if (element) frameLine(map, element, lines, { bearing: map.getBearing(), uphill })
    }
    if (!isDrawn) reframe.current = frame
    const draw = () => {
      showTrack(map, latest.current, abort.signal)
        .then(() => {
          if (abort.signal.aborted) return
          setDrawnOnce(true)
          frame()
        })
        // Drawing or framing. Not logged: the error may quote the file's places.
        .catch(() => {
          if (!abort.signal.aborted) failed.current()
        })
    }
    // Not isStyleLoaded(): it is false while tiles stream in. The slope layer is there once the
    // style is parsed.
    if (!isDrawn) {
      if (map.getLayer(SLOPE_LAYER)) draw()
      else map.once('style.load', draw)
    }
    return () => {
      abort.abort()
      map.off('style.load', draw)
      removeTrack(map)
      reframe.current = () => {}
    }
  }, [map, isDrawn])

  // The trim, each point drawn and the marks redraw the line where the camera is. Until a file's
  // line is first drawn, `draw` has it.
  // While a point is dragged the line on the map is ahead of this one.
  useEffect(() => {
    if (!map || moving || (!isDrawn && !(drawnOnce && map.getSource(TRACK_SOURCE)))) return
    const abort = new AbortController()
    const show = () => {
      showTrack(map, shape, abort.signal, { dashes: track.dashes, marks }).catch(() => {
        if (!abort.signal.aborted) failed.current()
      })
    }
    if (map.getLayer(SLOPE_LAYER)) show()
    else map.once('style.load', show)
    return () => {
      abort.abort()
      map.off('style.load', show)
    }
  }, [map, shape, isDrawn, track.dashes, marks, drawnOnce, moving])

  const toggle = () => setOpen((was) => !was)
  // The panel changed height: the line is framed in what is left.
  const toggled = useRef(open)
  const unseen = useRef(false)
  useEffect(() => {
    if (toggled.current === open) return
    toggled.current = open
    unseen.current = open
    reframe.current()
  }, [open])
  // The charts just opened come into view, once: they are empty until the terrain is read.
  const charted = profile.broken || columns.length > 0
  useEffect(() => {
    if (!open || !charted || !unseen.current) return
    unseen.current = false
    charts.current?.scrollIntoView({ block: 'nearest' })
  }, [open, charted])

  const measured = !drawn || drawn.points > 1
  // Dashed stretches would not be cut with the line.
  const trimmable = !drawn && !track.dashes
  // A sender's name never stands alone, where it would read as Ubac's own words.
  const sharedTitle = shared && ['Shared line', track.name].filter(Boolean).join(': ')
  const title = drawn ? 'Drawn line' : (sharedTitle ?? track.name ?? 'Unnamed line')
  // A line with its own elevations is written as it stands. One without waits for the terrain,
  // and if that cannot be read at all it is written without elevation, and said so.
  const own = useMemo(() => hasElevation(track.lines), [track])
  const exportable = own || profile.broken || (profile.profile !== null && !stale)
  // Which end is up: the file's elevations, or those measured along a line without them. With
  // part of those missing, the highest known point may not be the top.
  const whole = !stale && profile.profile?.missingElevation === false && columns.length > 0
  const relief = useMemo(
    () => (own ? lines : whole ? linesOfColumns(columns) : null),
    [own, lines, whole, columns],
  )
  const top = useTopView(map, panel, relief, lines, {
    lines: () => (isDrawn ? latest.current : file.current.lines),
    uphill: isDrawn ? null : (file.current.uphill ?? null),
  })
  // The file says of the paths what the panel does: it goes where the panel is not.
  const description =
    [shared && SHARED_NOTE, simplifiedNote, sketched && SKETCH_NOTE, pathsNote]
      .filter((note) => typeof note === 'string')
      .join(' ') || undefined
  const makeGpx = async () => {
    const gpx = { name: title, description }
    if (!own && !profile.broken) return profile.exportGpx({ gpx, trim })
    return { text: await writeInWorker({ ...gpx, segments: lines }), partial: !own }
  }
  // What the last export has to say, until the line or the trim changes.
  const [exportNote, setExportNote] = useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of either is what clears it
  useEffect(() => setExportNote(''), [lines])
  // The line as it is when the button is pressed.
  const [video, setVideo] = useState<VideoLine | null>(null)
  const filmed = !stale && columns.length > 0 ? profile.profile : null
  const film = () => {
    if (!filmed) return
    const notes = [
      SLOPE_NOTE,
      BULLETINS_NOTE,
      LINE_WARNING,
      STEEP_FACES_NOTE,
      profile.coarse && COARSE_NOTE,
      filmed.step > SAMPLE_STEP && longLineNote(filmed.step),
      shared && SHARED_NOTE,
      simplifiedNote,
      sketched && SKETCH_NOTE,
      // A stretch drawn straight for lack of a path, as the panel says it.
      drawn?.notice,
      pathsNote,
    ].filter((note): note is string => Boolean(note))
    const name = drawn ? null : (sharedTitle ?? track.name)
    setVideo({
      name,
      drawn: shape,
      measured: lines,
      profile: filmed,
      notes,
      origin: drawn ? 'drawn' : shared ? 'shared' : 'file',
      failed: profile.failed,
      dashes: track.dashes,
    })
  }
  const [sharing, setSharing] = useState(false)
  // Here and not in the box, which a phone turned on its side draws anew.
  const [linkName, setLinkName] = useState('')
  const shareButton = useRef<HTMLButtonElement>(null)
  const unshared = useRef(false)
  // Back to the button that opened it, once it is on the page again.
  useEffect(() => {
    if (sharing || !unshared.current) return
    unshared.current = false
    shareButton.current?.focus()
  }, [sharing])
  const toLink = useMemo(
    () => ({
      lines,
      straight: track.dashes?.straight,
      drawn: sketched,
      paths: pathsNote !== undefined,
      simplified: shared?.simplified,
    }),
    [lines, track.dashes, sketched, pathsNote, shared],
  )
  const details = (
    <>
      <p className="profile__text">
        Terrain slope estimated from Mapterhorn elevation data.{' '}
        {profile.profile &&
          (profile.profile.elevationSource === 'file'
            ? 'Line gradient from the file’s elevations.'
            : 'Line gradient from the same data.')}
      </p>
      <p className="profile__text">{STEEP_FACES_NOTE}</p>
    </>
  )
  const info = (
    <Info label="Chart details" place={placeChartInfo}>
      {details}
    </Info>
  )
  const remove = (
    <button
      type="button"
      className="track-panel__remove icon-button"
      aria-label="Remove line"
      onClick={onRemove}
    >
      <Icon name="close" />
    </button>
  )
  // A drawn line is exported once it is finished, not while its tools are up.
  const actions = measured && !drawn?.tools && (
    <>
      <button
        type="button"
        className="track-panel__top icon-button"
        aria-label="View from the top"
        title="View from the top"
        aria-pressed={top.on}
        disabled={!top.available}
        onClick={top.press}
      >
        <Icon name="eye" filled={top.on} />
      </button>
      <button
        type="button"
        className="track-panel__export icon-button"
        aria-label="Make a video, poster or card"
        title="Make a video, poster or card"
        disabled={!filmed}
        onClick={film}
      >
        <Icon name="video" />
      </button>
      <ExportButton
        disabled={!exportable}
        fileName={gpxFileName(drawn ? null : track.name)}
        make={makeGpx}
        partialNote={profile.broken ? TERRAIN_UNREAD : TERRAIN_PARTLY}
        onNote={setExportNote}
      />
    </>
  )
  const status = (
    <>
      <p className="profile__status" role="status">
        {drawn?.points === 0 && 'Tap the map to add points.'}
        {drawn?.points === 1 && 'Add another point to measure the line.'}
        {drawn?.undrawn && ' The line could not be drawn on the map.'}
        {drawn?.notice && ` ${drawn.notice}`}
        {exportNote}
      </p>
      {drawn?.onRetry && (
        <button type="button" className="profile__button" onClick={drawn.onRetry}>
          Try again
        </button>
      )}
    </>
  )
  const figures = <LineFigures profile={profile.profile} stale={stale} broken={profile.broken} />
  const shareLink = (
    <ShareLink
      line={toLink}
      name={linkName}
      onName={setLinkName}
      onClose={() => {
        unshared.current = true
        setSharing(false)
        setLinkName('')
      }}
    />
  )
  // Once the line is finished, and its paths are found.
  const copyLink = !drawn?.tools && (
    <button
      ref={shareButton}
      type="button"
      className="profile__button share__open"
      disabled={moving}
      onClick={() => setSharing(true)}
    >
      <Icon name="link" />
      Copy link
    </button>
  )
  const profileView = (
    <LineProfileView map={map} {...profile} stale={stale} keyed={keyed} onRetry={profile.retry}>
      {trimmable && profile.profile && (
        <TrimControls length={profile.profile.fullLength} trim={trim} onChange={setTrim} />
      )}
    </LineProfileView>
  )
  const note = (
    <>
      <span>{drawn ? SKETCH_NOTE : shared ? SHARED_NOTE : RECORDED_NOTE}</span>{' '}
      <span>{LINE_WARNING}</span>
      {simplifiedNote && <span> {simplifiedNote}</span>}
      {shared?.drawn && <span> {SKETCH_NOTE}</span>}
      {pathsNote && <span> {pathsNote}</span>}
    </>
  )
  const videoDialog = video && (
    <LazyPart load={loadVideoDialog} props={{ line: video, onClose: () => setVideo(null) }} />
  )

  if (upright)
    return (
      <>
        <ViewSheet
          section={panel}
          map={map}
          tab="line"
          view="line"
          label={drawn ? 'Drawn line' : 'Open track'}
          title={title}
          // Low when it comes: the line is looked at first, or drawn.
          raised={false}
          aside={
            <>
              {actions}
              {remove}
            </>
          }
          peek={
            <>
              {status}
              {measured && figures}
              {drawn?.tools}
              {measured && keyed && <SteepKey stale={!marked} coarse={profile.coarse} />}
              <p className="legend__note">{note}</p>
            </>
          }
        >
          {measured && (
            <>
              <div className="profile">{profileView}</div>
              {sharing && !drawn?.tools ? shareLink : copyLink}
              {profile.profile && (
                <p className="profile__text">{elevationFrom(profile.profile)}.</p>
              )}
              {details}
              {keyed && (
                <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
                  Avalanche bulletins
                </a>
              )}
            </>
          )}
        </ViewSheet>
        {videoDialog}
      </>
    )
  return (
    // As in the sheet, so that the dialog outlives a turn of the phone.
    <>
      <section
        ref={panel}
        className={`track-panel surface${drawn?.tools ? ' track-panel--drawing' : ''}${
          shared ? ' track-panel--shared' : ''
        }`}
        aria-label={drawn ? 'Drawn line' : 'Open track'}
      >
        <div className="track-panel__body panel-scroll">
          <div className="track-panel__head">
            {/* Text from the file: React writes it as text, never as HTML. */}
            <h2 className="track-panel__name" dir="auto">
              {title}
            </h2>
            {actions}
            {remove}
          </div>
          {status}
          {measured && (
            <>
              {figures}
              {sharing && !drawn?.tools ? (
                shareLink
              ) : (
                <div className="profile__head">
                  <button
                    type="button"
                    className="profile__toggle"
                    aria-expanded={open}
                    onClick={toggle}
                  >
                    {trimmable ? 'Charts and trim' : 'Charts'}
                    <Icon name="chevron" />
                  </button>
                  {copyLink}
                  {open && !keyed && columns.length > 0 && info}
                </div>
              )}
            </>
          )}
          {measured && open && (
            <div ref={charts} className="profile">
              {profileView}
            </div>
          )}
        </div>
        {measured && keyed && <SteepKey stale={!marked} coarse={profile.coarse} info={info} />}
        {drawn?.tools}
        {/* Always shown while a line is open, outside what scrolls (constitution I). */}
        <p className="track-panel__note">
          {note}
          {filtered && <span className="track-panel__filter"> {FILTER_NOTE}</span>}
        </p>
      </section>
      {videoDialog}
    </>
  )
}
