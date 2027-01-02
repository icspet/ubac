import {
  browserPointReader,
  formatAspect,
  formatCoordinates,
  formatReadingElevation,
  formatSlope,
  type LinkedPoint,
  type MapViewId,
  type PointAnswer,
  paintedSlopeZoom,
  pointMoved,
  readoutAnnouncement,
  roundPoint,
  slopeShowsClasses,
  TERRAIN_FAILED,
  TERRAIN_PARTLY_FAILED,
} from '@ubac/map-engine'
import { slopeClass } from '@ubac/map-engine/slope-class'
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { makeRoomOver, showOverSheet } from '../map/inset'
import { DOCKED, DOCKED_UPRIGHT } from '../media'
import { CopyButton } from './CopyButton'
import { GLACIER_FAILED, GLACIER_NOTE, OUTLINE_NOTE } from './filterNote'
import { GlacierNote } from './GlacierNote'
import { Icon } from './Icon'
import { MoreBelow } from './MoreBelow'
import { PointDanger } from './PointDanger'
import { PointForecast } from './PointForecast'
import { EDGE } from './placeDetail'
import { sheetCovers } from './publishHeight'
import { SheetHandle } from './SheetHandle'
import { SlopeSwatch } from './SlopeSwatch'
import type { LightAt } from './SunView'
import { useEscape } from './useEscape'
import { useMoreBelow } from './useMoreBelow'
import { useOnGlacier } from './useOnGlacier'
import { WinterNotes } from './WinterNotes'

interface Props {
  map: MapLibreMap | null
  view: MapViewId
  /** Pinned when the card is made: the point of a link. It takes no focus. */
  pinned: LinkedPoint | null
  /** Told the pinned point, and null once there is none or the card is gone. */
  onPin: (point: LinkedPoint | null) => void
  /** While the sun view is on: a new one after each change of its picture. */
  lightAt?: LightAt | undefined
}

interface Target {
  lng: number
  lat: number
  pinned: boolean
}

interface Shown {
  target: Target
  answer: PointAnswer
}

const HOVER_INTERVAL_MS = 80
const LIGHT = { sun: 'Sun', shade: 'Shade', unknown: 'Unknown' } as const
/** Gap between the point and the card, so the card never covers it. */
const GAP = 20

// Always from the z13 DEM, whatever the map zoom, so the degrees fall in the class painted there.
const readPoint = browserPointReader()
const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches

export function PointReadout({ map, view, pinned, onPin, lightAt }: Props) {
  const [target, setTarget] = useState<Target | null>(() => pinned && { ...pinned, pinned: true })
  const [shown, setShown] = useState<Shown | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  // The tapped pixel, kept until the camera moves, so the point can be resolved again once
  // the terrain under it has loaded in detail.
  const tapped = useRef<{ x: number; y: number } | null>(null)
  const focusOnShow = useRef(false)
  const body = useMoreBelow()

  // A hover preview is not a marked point.
  const marked = target?.pinned ? target : null
  useEffect(() => {
    onPin(marked && { lat: marked.lat, lng: marked.lng })
    return () => onPin(null)
  }, [marked, onPin])

  const dismiss = () => {
    // Give focus back to the map if it sat in the card, or it would fall to the page.
    if (card.current?.contains(document.activeElement)) map?.getCanvas().focus()
    tapped.current = null
    setTarget(null)
  }

  // Tap or click pins a point. On a mouse, hovering previews one until it is pinned.
  useEffect(() => {
    if (!map) return
    const hover = canHover()
    let timer: number | undefined
    let latest: MapMouseEvent | undefined

    const flush = () => {
      timer = undefined
      const e = latest
      if (!e) return
      setTarget((t) => (t?.pinned ? t : { lng: e.lngLat.lng, lat: e.lngLat.lat, pinned: false }))
    }
    const onMove = (e: MapMouseEvent) => {
      if (e.originalEvent.buttons !== 0) return
      latest = e
      if (timer === undefined) timer = window.setTimeout(flush, HOVER_INTERVAL_MS)
    }
    const clearHover = () => {
      latest = undefined
      window.clearTimeout(timer)
      timer = undefined
      setTarget((t) => (t?.pinned ? t : null))
    }
    const onMoveStart = () => {
      tapped.current = null
      clearHover()
    }
    const onClick = (e: MapMouseEvent) => {
      clearHover()
      tapped.current = map.isMoving() ? null : { x: e.point.x, y: e.point.y }
      focusOnShow.current = true
      setTarget({ ...roundPoint(e.lngLat), pinned: true })
    }

    // Enter on the focused map pins its centre, so the keyboard can read a point too.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      clearHover()
      tapped.current = null
      focusOnShow.current = true
      const c = map.getCenter()
      setTarget({ ...roundPoint(c), pinned: true })
    }
    // With coarse relief the tap may have landed on the wrong ground. When the view settles,
    // resolve the same pixel again and move the point if it differs.
    const onIdle = () => {
      const px = tapped.current
      if (!px) return
      const p = map.unproject([px.x, px.y])
      setTarget((t) => (t?.pinned && pointMoved(t, p) ? { ...roundPoint(p), pinned: true } : t))
    }

    map.on('click', onClick)
    map.on('idle', onIdle)
    map.on('movestart', onMoveStart)
    map.getCanvas().addEventListener('keydown', onKey)
    if (hover) {
      map.on('mousemove', onMove)
      map.getCanvas().addEventListener('mouseleave', clearHover)
    }
    return () => {
      window.clearTimeout(timer)
      map.off('click', onClick)
      map.off('idle', onIdle)
      map.off('movestart', onMoveStart)
      map.getCanvas().removeEventListener('keydown', onKey)
      map.off('mousemove', onMove)
      map.getCanvas().removeEventListener('mouseleave', clearHover)
    }
  }, [map])

  useEscape(true, dismiss, 'window')

  // Sample the DEM for the current target. A newer target abandons an older read.
  useEffect(() => {
    if (!map || !target) {
      setShown(null)
      return
    }
    let abort: AbortController | undefined
    let painted: number | undefined
    // Again when the zoom changes the slope painted there, so that the degrees go with the colour.
    const read = () => {
      const zoom = paintedSlopeZoom(map, target, slopeShowsClasses)
      if (zoom === painted) return
      painted = zoom
      abort?.abort()
      const current = new AbortController()
      abort = current
      readPoint(target.lng, target.lat, current.signal, zoom).then((answer) => {
        if (!current.signal.aborted) setShown({ target, answer })
      })
    }
    read()
    map.on('idle', read)
    return () => {
      map.off('idle', read)
      abort?.abort()
    }
  }, [map, target])

  // Follow the map without a React render per frame.
  useEffect(() => {
    if (!map || !shown) return
    const { lng, lat } = shown.target
    let placed = ''
    const place = () => {
      const a = anchor.current
      const c = card.current
      const mark = a?.querySelector<HTMLElement>('.readout__mark')
      if (!a || !c || !mark) return
      // Docked at the bottom by the stylesheet, wherever the point is.
      const docked = shown.target.pinned && window.matchMedia(DOCKED).matches
      const p = map.project([lng, lat])
      // The relief of a linked point arrives after its card, and moves it with no move of the map.
      if (`${p.x},${p.y},${docked}` === placed) return
      placed = `${p.x},${p.y},${docked}`
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const cw = c.offsetWidth
      const ch = c.offsetHeight
      const below = p.y - GAP - ch < EDGE
      const left = Math.min(Math.max(p.x - cw / 2, EDGE), Math.max(EDGE, w - cw - EDGE))
      // Over the low sheet, which would cover its foot, but never over its point.
      const over = Math.max(EDGE, Math.min(p.y - GAP, h - sheetCovers()) - ch)
      const top = below ? p.y + GAP : over
      mark.style.transform = `translate(${p.x}px, ${p.y}px)`
      a.dataset.visible = p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h ? 'true' : 'false'
      c.style.transform = docked ? '' : `translate(${left}px, ${top}px)`
      c.style.setProperty('--readout-origin', `${p.x - left}px ${below ? '0' : '100%'}`)
    }
    place()
    map.on('render', place)
    // The card grows when its fonts arrive, and then it is no longer centred on the point.
    const resized = new ResizeObserver(() => {
      placed = ''
      place()
    })
    if (card.current) resized.observe(card.current)
    return () => {
      resized.disconnect()
      map.off('render', place)
    }
  }, [map, shown])

  // Once for each pinned point, and not as its data arrives: a docked card must not hide it.
  const pinnedAt = shown?.target.pinned ? shown.target : null
  useEffect(() => {
    if (!map || !pinnedAt) return
    const docked = window.matchMedia(DOCKED).matches
    if (!docked && !sheetCovers()) return
    const show = () => {
      const tall = card.current?.offsetHeight
      if (!tall) return
      if (docked) showOverSheet(map, pinnedAt, tall)
      // A pixel more, or rounding could leave it a hair short.
      else makeRoomOver(map, pinnedAt, { above: tall + GAP + EDGE + 1, below: tall + GAP })
    }
    show()
    // The relief of a linked point arrives after its card and moves it: looked at once more,
    // unless the user has moved the map by then.
    map.once('idle', show)
    const leave = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) map.off('idle', show)
    }
    map.on('movestart', leave)
    return () => {
      map.off('idle', show)
      map.off('movestart', leave)
    }
  }, [map, pinnedAt])

  // A pinned point moves focus to the close button once its figures are there.
  useEffect(() => {
    if (shown?.target.pinned && focusOnShow.current) {
      focusOnShow.current = false
      // Not if the focus has gone to another control since: it would take it from there.
      const on = document.activeElement
      const free =
        on === document.body || map?.getContainer().contains(on) || card.current?.contains(on)
      if (free) closeButton.current?.focus({ preventScroll: true })
    }
  }, [shown, map])

  const glacier = useOnGlacier(marked)
  const glacierLine =
    glacier === 'on'
      ? `${GLACIER_NOTE} ${OUTLINE_NOTE}`
      : glacier === 'failed'
        ? GLACIER_FAILED
        : ''

  // One region that is always in the page, so a screen reader hears its text change.
  const reading = shown?.answer === 'failed' ? undefined : shown?.answer
  const facing =
    reading && reading.aspect !== null ? ` Aspect ${formatAspect(reading.aspect)}.` : ''
  const light =
    shown && lightAt ? LIGHT[lightAt(shown.target.lng, shown.target.lat) ?? 'unknown'] : ''
  const announcement = shown?.target.pinned
    ? readoutAnnouncement(shown.answer) +
      facing +
      (light && ` ${light}.`) +
      (glacierLine && ` ${glacierLine}`)
    : ''
  const live = (
    <div className="visually-hidden" role="status" data-readout-status>
      {announcement}
    </div>
  )

  if (!shown) return live
  const { answer, target: at } = shown
  const coordinates = formatCoordinates(at)
  const steep = reading?.slope ?? null
  const cls = steep === null ? null : slopeClass(steep)

  return (
    <>
      {live}
      <div className="readout" ref={anchor}>
        <span className="readout__mark" aria-hidden="true" />
        <div className="readout__place" ref={card}>
          <section
            className="readout__card surface"
            data-pinned={at.pinned}
            aria-label="Point readout"
            data-sheet={at.pinned || undefined}
          >
            <div className="readout__row">
              {at.pinned && (
                // The level of the bulletin stays in sight for as long as the point does (spec 014).
                <SheetHandle name="point" media={DOCKED_UPRIGHT} whole onClose={dismiss} />
              )}
              {reading ? (
                <dl className="readout__figures">
                  <div>
                    <dt>Elevation</dt>
                    <dd>{formatReadingElevation(reading.elevation)}</dd>
                  </div>
                  <div>
                    <dt>Slope</dt>
                    <dd>
                      {steep === null ? 'Unknown' : `${formatSlope(steep)}°`}
                      {cls !== null && <SlopeSwatch cls={cls} />}
                    </dd>
                  </div>
                  <div>
                    <dt>Aspect</dt>
                    <dd>{reading.aspect === null ? 'Unknown' : formatAspect(reading.aspect)}</dd>
                  </div>
                  {light && (
                    <div>
                      <dt>Light</dt>
                      <dd>{light}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="readout__empty">{answer === 'failed' ? TERRAIN_FAILED : 'No data'}</p>
              )}
              {at.pinned && (
                <button
                  type="button"
                  className="readout__close icon-button"
                  ref={closeButton}
                  aria-label="Close point readout"
                  onClick={dismiss}
                >
                  <Icon name="close" />
                </button>
              )}
              {/* A docked card puts the legend away: what it says of a glacier in view goes here. */}
              {at.pinned && glacier !== 'on' && (
                <div className="readout__glacier-view">
                  <GlacierNote map={map} view={view} />
                </div>
              )}
            </div>
            {reading && steep === null && <p className="readout__empty">{TERRAIN_PARTLY_FAILED}</p>}
            {/* Out of the part that scrolls, so that it is read on a docked card too. */}
            {at.pinned && glacierLine && <p className="readout__glacier">{glacierLine}</p>}
            {/* A docked card puts the legend away, and the drawn snow stays in sight. */}
            {at.pinned && view === 'winter' && (
              <div className="readout__winter">
                <WinterNotes />
              </div>
            )}
            {at.pinned && (
              <div className="readout__body" ref={body.ref}>
                <div className="readout__more">
                  {/* Without an elevation the answer would be of another height (spec 012). */}
                  {reading && (
                    <PointForecast
                      map={map}
                      point={at}
                      elevation={reading.elevation}
                      onFocusLost={() => closeButton.current?.focus()}
                    />
                  )}
                  {/* With no elevation too: the level is never dropped (spec 014, SC-003). */}
                  <PointDanger
                    map={map}
                    point={at}
                    elevation={reading?.elevation ?? Number.NaN}
                    aspect={reading?.aspect ?? Number.NaN}
                    onFocusLost={() => closeButton.current?.focus()}
                  />
                  <div className="readout__coords">
                    <span className="readout__coordinates">{coordinates}</span>
                    <CopyButton
                      className="readout__copy"
                      icon="copy"
                      label={
                        <>
                          Copy<span className="visually-hidden"> coordinates</span>
                        </>
                      }
                      done="Copied"
                      said="Coordinates copied"
                      ask="Copy these coordinates"
                      about={coordinates}
                      text={() => coordinates}
                    />
                  </div>
                </div>
              </div>
            )}
            {at.pinned && body.more && <MoreBelow className="readout__hint" />}
          </section>
        </div>
      </div>
    </>
  )
}
