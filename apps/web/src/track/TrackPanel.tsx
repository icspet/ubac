import { SLOPE_LAYER } from '@ubac/map-engine'
import type { Trim } from '@ubac/map-engine/profile'
import {
  cameraForTrack,
  type Inset,
  removeTrack,
  showTrack,
  TRACK_SOURCE,
  trimLines,
} from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { holdHash } from './holdHash'
import { LineFigures } from './LineFigures'
import { LineProfileView } from './LineProfileView'
import { TrimControls } from './TrimControls'
import type { OpenedTrack } from './trackCode'
import { useLineProfile } from './useLineProfile'

interface Props {
  map: MapLibreMap | null
  track: OpenedTrack
  onRemove: () => void
  onFail: () => void
}

/** Room between the line and the controls, for the relief and the marks at its ends. */
const GAP = 32
/** The least map beside the legend, or above it, that a line is framed in. */
const BESIDE = 100
/** The layout with the panel across the screen; matches the media queries in app.css. */
const PORTRAIT = '(max-width: 720px) and (min-height: 501px)'
/** Where the charts have room to be open from the start. */
const ROOMY = '(min-width: 721px) and (min-height: 501px)'
const UNTRIMMED: Trim = { start: 0, end: 0 }

/** What the controls cover, measured, so the camera can frame the line clear of them. */
function measureInset(panel: DOMRect, width: number, height: number): Inset {
  const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
  const row = rect('.chrome--top')?.bottom ?? 0
  const legend = rect('.legend')
  const switcher = rect('.chrome--bottom .segmented')?.top ?? height
  if (window.matchMedia(PORTRAIT).matches) {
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

export function TrackPanel({ map, track, onRemove, onFail }: Props) {
  const panel = useRef<HTMLElement>(null)
  const failed = useRef(onFail)
  failed.current = onFail

  const [open, setOpen] = useState(() => window.matchMedia(ROOMY).matches)
  const [trim, setTrim] = useState(UNTRIMMED)
  const profile = useLineProfile(track.lines, trim)
  // Not the profile's own: what is trimmed leaves the map without waiting for the terrain.
  const lines = useMemo(() => trimLines(track.lines, trim.start, trim.end), [track, trim])
  const latest = useRef(lines)
  latest.current = lines
  const reframe = useRef<() => void>(() => {})
  const charts = useRef<HTMLDivElement>(null)

  // The attribution and the phone legend make room for the panel by its height (app.css).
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

  // The line is on the map while this panel is on the page.
  useEffect(() => {
    if (!map) return
    const abort = new AbortController()
    const frame = () => {
      const element = panel.current
      if (!element) return
      const container = map.getContainer()
      const size = { width: container.clientWidth, height: container.clientHeight }
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const { duration, ...target } = cameraForTrack(
        track.lines,
        size,
        measureInset(element.getBoundingClientRect(), size.width, size.height),
        { bearing: map.getBearing(), uphill: track.uphill },
        reduced,
      )
      // The link must not take the place of the line; it follows the view again once the user
      // moves the map.
      const release = holdHash(map)
      try {
        if (duration === 0) map.jumpTo(target)
        else map.flyTo({ ...target, duration, essential: true })
      } finally {
        release()
      }
    }
    reframe.current = frame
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
    if (map.getLayer(SLOPE_LAYER)) draw()
    else map.once('style.load', draw)
    return () => {
      abort.abort()
      map.off('style.load', draw)
      removeTrack(map)
      reframe.current = () => {}
    }
  }, [map, track])

  // The trim redraws the line where the camera is. Until the line is first drawn, `draw` has it.
  useEffect(() => {
    if (!map?.getSource(TRACK_SOURCE)) return
    const abort = new AbortController()
    showTrack(map, lines, abort.signal).catch(() => {
      if (!abort.signal.aborted) failed.current()
    })
    return () => abort.abort()
  }, [map, lines])

  const toggle = () => setOpen((was) => !was)
  // The panel changed height: the line is framed in what is left, and the charts come into view.
  const toggled = useRef(open)
  useEffect(() => {
    if (toggled.current === open) return
    toggled.current = open
    reframe.current()
    if (open) charts.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  return (
    <section ref={panel} className="track-panel surface" aria-label="Open track">
      <div className="track-panel__body">
        <div className="track-panel__head">
          {/* Text from the file: React writes it as text, never as HTML. */}
          <h2 className="track-panel__name" dir="auto">
            {track.name ?? 'Unnamed line'}
          </h2>
          <button
            type="button"
            className="track-panel__remove"
            aria-label="Remove line"
            onClick={onRemove}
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
        </div>
        <LineFigures profile={profile.profile} />
        <button type="button" className="profile__toggle" aria-expanded={open} onClick={toggle}>
          Charts and trim
        </button>
        {open && (
          <div ref={charts} className="profile">
            <LineProfileView map={map} {...profile} onRetry={profile.retry} />
            {profile.profile && (
              <TrimControls length={profile.profile.fullLength} trim={trim} onChange={setTrim} />
            )}
          </div>
        )}
      </div>
      {/* Always shown while a line is open, outside what scrolls (constitution I). */}
      <p className="track-panel__note">
        <span>A recorded track says where someone went, not that it can be skied today.</span>{' '}
        <span>Terrain above and beside the line can avalanche too.</span>
      </p>
    </section>
  )
}
