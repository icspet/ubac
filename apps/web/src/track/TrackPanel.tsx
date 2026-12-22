import { SLOPE_LAYER } from '@ubac/map-engine'
import { cameraForTrack, type Inset, removeTrack, showTrack } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { holdHash } from './holdHash'
import type { OpenedTrack } from './trackCode'

interface Props {
  map: MapLibreMap | null
  track: OpenedTrack
  onRemove: () => void
  onFail: () => void
}

/** Room between the line and the controls, for the relief and the marks at its ends. */
const GAP = 32
/** The layout with the panel across the screen; matches the media queries in app.css. */
const PORTRAIT = '(max-width: 720px) and (min-height: 501px)'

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
  const onLeft = panel.left < width / 2
  return {
    top: row + GAP,
    bottom: height - switcher + GAP,
    left: Math.max(onLeft ? panel.right : 0, legend?.right ?? 0) + GAP,
    right: (onLeft ? 0 : width - panel.left) + GAP,
  }
}

export function TrackPanel({ map, track, onRemove, onFail }: Props) {
  const panel = useRef<HTMLElement>(null)
  const failed = useRef(onFail)
  failed.current = onFail

  // The attribution and the phone legend make room for the panel by its height (app.css).
  useEffect(() => {
    const element = panel.current
    if (!element) return
    const { style } = document.documentElement
    const observer = new ResizeObserver(() => {
      style.setProperty('--track-panel-height', `${element.offsetHeight}px`)
    })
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
    const draw = () => {
      showTrack(map, track.lines, abort.signal)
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
    }
  }, [map, track])

  return (
    <section ref={panel} className="track-panel surface" aria-label="Open track">
      <div className="track-panel__head">
        {/* Text from the file: React writes it as text, never as HTML. */}
        <h2 className="track-panel__name" dir="auto">
          {track.name ?? 'Recorded track'}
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
      <p className="track-panel__note">
        A recorded track says where someone went, not that it can be skied today.
      </p>
    </section>
  )
}
