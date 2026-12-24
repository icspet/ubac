import { FLIGHT, SLOPE_LAYER } from '@ubac/map-engine'
import type { Trim } from '@ubac/map-engine/profile'
import {
  cameraForTrack,
  curveLines,
  GPX_MAX_DEVIATION,
  gpxFileName,
  hasElevation,
  type Inset,
  removeTrack,
  showTrack,
  TRACK_SOURCE,
  trimLines,
} from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { motionQuery, PHONE_UPRIGHT, ROOMY } from '../media'
import { FILTER_NOTE, LINE_WARNING, SKETCH_NOTE } from '../ui/filterNote'
import { Icon } from '../ui/Icon'
import { Info } from '../ui/Info'
import { ExportButton } from './ExportButton'
import { holdHash } from './holdHash'
import { LineFigures } from './LineFigures'
import { LineProfileView } from './LineProfileView'
import { TrimControls } from './TrimControls'
import type { OpenedTrack } from './trackCode'
import { useLineProfile } from './useLineProfile'
import { writeInWorker } from './writeInWorker'

interface Props {
  /** A terrain filter is set: on a phone its note is said here, where its panel has no room. */
  filtered?: boolean | undefined
  map: MapLibreMap | null
  track: OpenedTrack
  onRemove: () => void
  onFail: () => void
  /** Set for a line drawn by hand: no file to frame, trim or quote. */
  /** `moving`: a point is being dragged, and the line on the map is ahead of the figures. */
  drawn?: { points: number; tools: ReactNode; undrawn: boolean; moving: boolean }
}

/** Room between the line and the controls, for the relief and the marks at its ends. */
const GAP = 32
/** The least map beside the legend, or above it, that a line is framed in. */
const BESIDE = 100
const UNTRIMMED: Trim = { start: 0, end: 0 }
const TERRAIN_PARTLY = 'Some terrain data could not be loaded: the GPX has no elevation there.'
const TERRAIN_UNREAD = 'The terrain data could not be read: the GPX has no elevation.'

/** What the controls cover, measured, so the camera can frame the line clear of them. */
function measureInset(panel: DOMRect, width: number, height: number): Inset {
  const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
  const row = rect('.chrome--top')?.bottom ?? 0
  const legend = rect('.legend')
  const switcher = rect('.chrome--bottom .segmented')?.top ?? height
  if (window.matchMedia(PHONE_UPRIGHT).matches) {
    return {
      top: panel.bottom + GAP,
      bottom: height - Math.min(legend?.top ?? switcher, switcher) + GAP,
      left: GAP,
      right: GAP,
    }
  }
  // With hardly any map between the legend and the panel, the line goes above the legend.
  const above =
    legend !== undefined &&
    panel.left - legend.right < BESIDE &&
    legend.top - row > 2 * GAP + BESIDE
  return {
    top: row + GAP,
    bottom: height - (above ? Math.min(legend.top, switcher) : switcher) + GAP,
    left: (above ? 0 : (legend?.right ?? 0)) + GAP,
    right: width - panel.left + GAP,
  }
}

export function TrackPanel({ map, track, onRemove, onFail, drawn, filtered }: Props) {
  const isDrawn = drawn !== undefined
  // A file's line never changes while its panel is up; a drawn one does, and is never framed.
  const file = useRef(track)
  const panel = useRef<HTMLElement>(null)
  const failed = useRef(onFail)
  failed.current = onFail

  const [open, setOpen] = useState(() => window.matchMedia(ROOMY).matches)
  const [trim, setTrim] = useState(UNTRIMMED)
  const profile = useLineProfile(track.lines, trim)
  // Not the profile's own: what is trimmed leaves the map without waiting for the terrain.
  const lines = useMemo(() => trimLines(track.lines, trim.start, trim.end), [track, trim])
  // A file's line is drawn as a soft curve, never far from it; its figures are the file's. A drawn
  // line comes as its curve, and is measured along it.
  const shape = useMemo(
    () => (isDrawn ? lines : curveLines(lines, GPX_MAX_DEVIATION)),
    [lines, isDrawn],
  )
  const latest = useRef(shape)
  latest.current = shape
  const stale = profile.stale || drawn?.moving === true
  const reframe = useRef<() => void>(() => {})
  const charts = useRef<HTMLDivElement>(null)

  // The attribution and the phone legend make room for the panel by its height (TrackPanel.css).
  useEffect(() => {
    const element = panel.current
    if (!element) return
    const { style } = document.documentElement
    const publish = () => style.setProperty('--track-panel-height', `${element.offsetHeight}px`)
    // At once: the first framing of the line measures the legend, which depends on it.
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(element)
    return () => {
      observer.disconnect()
      style.removeProperty('--track-panel-height')
    }
  }, [])

  // The line is on the map while this panel is on the page. A file's line is framed once drawn.
  useEffect(() => {
    if (!map) return
    const abort = new AbortController()
    const frame = () => {
      const element = panel.current
      if (!element) return
      const container = map.getContainer()
      const size = { width: container.clientWidth, height: container.clientHeight }
      const reduced = motionQuery().matches
      const { duration, ...target } = cameraForTrack(
        file.current.lines,
        size,
        measureInset(element.getBoundingClientRect(), size.width, size.height),
        { bearing: map.getBearing(), uphill: file.current.uphill },
        reduced,
      )
      // The link must not take the place of the line; it follows the view again once the user
      // moves the map.
      const release = holdHash(map)
      try {
        if (duration === 0) map.jumpTo(target)
        // Named as a flight, so that the colours and the shading wait for its end.
        else map.flyTo({ ...target, duration, essential: true }, { [FLIGHT]: target })
      } finally {
        release()
      }
    }
    if (!isDrawn) reframe.current = frame
    const draw = () => {
      showTrack(map, latest.current, abort.signal)
        .then(() => {
          if (!abort.signal.aborted) frame()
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

  // The trim and each point drawn redraw the line where the camera is. Until a file's line is
  // first drawn, `draw` has it.
  useEffect(() => {
    if (!map || (!isDrawn && !map.getSource(TRACK_SOURCE))) return
    const abort = new AbortController()
    const show = () => {
      showTrack(map, shape, abort.signal).catch(() => {
        if (!abort.signal.aborted) failed.current()
      })
    }
    if (map.getLayer(SLOPE_LAYER)) show()
    else map.once('style.load', show)
    return () => {
      abort.abort()
      map.off('style.load', show)
    }
  }, [map, shape, isDrawn])

  const toggle = () => setOpen((was) => !was)
  // The panel changed height: the line is framed in what is left, and the charts come into view.
  const toggled = useRef(open)
  useEffect(() => {
    if (toggled.current === open) return
    toggled.current = open
    reframe.current()
    if (open) charts.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  const measured = !drawn || drawn.points > 1
  const title = drawn ? 'Drawn line' : (track.name ?? 'Unnamed line')
  // A line with its own elevations is written as it stands. One without waits for the terrain,
  // and if that cannot be read at all it is written without elevation, and said so.
  const own = useMemo(() => hasElevation(track.lines), [track])
  const exportable = own || profile.broken || (profile.profile !== null && !stale)
  const makeGpx = async () => {
    const gpx = { name: title, description: drawn ? SKETCH_NOTE : undefined }
    if (!own && !profile.broken) return profile.exportGpx({ gpx, trim })
    return { text: await writeInWorker({ ...gpx, segments: lines }), partial: !own }
  }
  // What the last export has to say, until the line or the trim changes.
  const [exportNote, setExportNote] = useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of either is what clears it
  useEffect(() => setExportNote(''), [lines])
  return (
    <section
      ref={panel}
      className={`track-panel surface${drawn?.tools ? ' track-panel--drawing' : ''}`}
      aria-label={drawn ? 'Drawn line' : 'Open track'}
    >
      <div className="track-panel__body">
        <div className="track-panel__head">
          {/* Text from the file: React writes it as text, never as HTML. */}
          <h2 className="track-panel__name" dir="auto">
            {title}
          </h2>
          {/* A drawn line is exported once it is finished, not while its tools are up. */}
          {measured && !drawn?.tools && (
            <ExportButton
              disabled={!exportable}
              fileName={gpxFileName(drawn ? null : track.name)}
              make={makeGpx}
              partialNote={profile.broken ? TERRAIN_UNREAD : TERRAIN_PARTLY}
              onNote={setExportNote}
            />
          )}
          <button
            type="button"
            className="track-panel__remove icon-button"
            aria-label="Remove line"
            onClick={onRemove}
          >
            <Icon name="close" />
          </button>
        </div>
        <p className="profile__status" role="status">
          {drawn?.points === 0 && 'Tap the map to add points.'}
          {drawn?.points === 1 && 'Add another point to measure the line.'}
          {drawn?.undrawn && ' The line could not be drawn on the map.'}
          {exportNote}
        </p>
        {measured && (
          <>
            <LineFigures profile={profile.profile} stale={stale} />
            <div className="profile__head">
              <button
                type="button"
                className="profile__toggle"
                aria-expanded={open}
                onClick={toggle}
              >
                {drawn ? 'Charts' : 'Charts and trim'}
                <Icon name="chevron" />
              </button>
              {open && profile.profile && profile.profile.columns.length > 0 && (
                <Info label="Chart details">
                  <p className="profile__text">
                    Terrain slope estimated from Mapterhorn elevation data.{' '}
                    {profile.profile.elevationSource === 'file'
                      ? 'Line gradient from the file’s elevations.'
                      : 'Line gradient from the same data.'}
                  </p>
                  <p className="profile__text">Short steep faces can read flatter than they are.</p>
                </Info>
              )}
            </div>
          </>
        )}
        {measured && open && (
          <div ref={charts} className="profile">
            <LineProfileView map={map} {...profile} stale={stale} onRetry={profile.retry}>
              {!drawn && profile.profile && (
                <TrimControls length={profile.profile.fullLength} trim={trim} onChange={setTrim} />
              )}
            </LineProfileView>
          </div>
        )}
      </div>
      {drawn?.tools}
      {/* Always shown while a line is open, outside what scrolls (constitution I). */}
      <p className="track-panel__note">
        <span>
          {drawn
            ? SKETCH_NOTE
            : 'A recorded track says where someone went, not that it can be skied today.'}
        </span>{' '}
        <span>{LINE_WARNING}</span>
        {filtered && <span className="track-panel__filter"> {FILTER_NOTE}</span>}
      </p>
    </section>
  )
}
