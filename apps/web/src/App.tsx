import {
  type LinkedPoint,
  leavesGroundBare,
  type MapViewId,
  pisteGradesShown,
  readLinkedPoint,
  readsPoints,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MapLost } from './map/MapLost'
import { MapView } from './map/MapView'
import { DOCKED, PHONE_LOW, ROOMY, TALL } from './media'
import { isHashHeld } from './track/holdHash'
import type { OpenedTrack, ReadFailure } from './track/trackCode'
import { AerialView } from './ui/AerialView'
import { AvalancheView } from './ui/AvalancheView'
import { Compass } from './ui/Compass'
import { DRAW_ID, DrawButton } from './ui/DrawButton'
import { ElevationLegend } from './ui/ElevationLegend'
import { filterHook } from './ui/filterHook'
import { LineButtons, useLineButtons } from './ui/LineButtons'
import { LazyPart } from './ui/lazyPart'
import { MapScale } from './ui/MapScale'
import { MapTools } from './ui/MapTools'
import { MapViewPicker } from './ui/MapViewPicker'
import { NoLineSheet } from './ui/NoLineSheet'
import { OPEN_TRACK_ID, OpenTrack, type TrackCode } from './ui/OpenTrack'
import { PlacesSheet } from './ui/PlacesSheet'
import { PointReadout } from './ui/PointReadout'
import { ReliefLegend } from './ui/ReliefLegend'
import { SearchBox } from './ui/SearchBox'
import { type SheetTab, SheetTabContext, SheetTabs } from './ui/SheetTabs'
import { SlopeLegend } from './ui/SlopeLegend'
import { type LightAt, SunView } from './ui/SunView'
import { TerrainFilterPanel, useTerrainFilter } from './ui/TerrainFilter'
import { useAddress } from './ui/useAddress'
import { useContourLayer } from './ui/useContourLayer'
import { useFilterLayer } from './ui/useFilterLayer'
import { useMedia } from './ui/useMedia'
import { usePlaces } from './ui/usePlaces'
import { useSteadyGlaciers } from './ui/useSteadyGlaciers'
import { type UnknownGround, useUnknownGround } from './ui/useUnknownGround'
import { loadContours, loadMapView, saveContours, saveMapView } from './ui/viewState'
import { WinterView } from './ui/WinterView'

type Line = { code: TrackCode; key: number } & (
  | { kind: 'file'; track: OpenedTrack }
  | { kind: 'drawn' }
)

type Legend = ComponentType<{
  map: MapLibreMap | null
  drawing?: boolean
  onLight: (lightAt: LightAt | null) => void
  pisteGrades: boolean
  unknown: UnknownGround
}>

// Loaded when the view is first picked.
const loadStationsView = () => import('./ui/StationsView')

function StationsLegend({ map, drawing }: { map: MapLibreMap | null; drawing?: boolean }) {
  return <LazyPart load={loadStationsView} props={{ map, drawing }} />
}

/** What each map view shows in the legend's place. The filter's panel says its own. */
const legends: Record<MapViewId, Legend | null> = {
  relief: ReliefLegend,
  slope: SlopeLegend,
  elevation: ElevationLegend,
  avalanche: AvalancheView,
  winter: WinterView,
  stations: StationsLegend,
  aerial: AerialView,
  sun: SunView,
  filter: null,
}

export function App() {
  const [mapView, setMapView] = useState(() => loadMapView())
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [cannotDraw, setCannotDraw] = useState(false)

  // The line lives here and nowhere else: not in storage, not in the address. A link carries one
  // only when the user copies it (spec 018). One at a time.
  const [line, setLine] = useState<Line | null>(null)
  const [drawMode, setDrawMode] = useState(false)
  const drawing = drawMode && line?.kind === 'drawn'
  // The view, the line and the places share one panel, one at a time (spec 022). A low screen has
  // no room for it.
  const [tab, setTab] = useState<SheetTab>('view')
  const tall = useMedia(TALL)
  const desk = useMedia(ROOMY)
  const lineButtons = useLineButtons()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const sheetTab = tall ? tab : null
  const hasLine = line !== null
  const tabs = useMemo(
    () => ({ tab: sheetTab, line: hasLine, slot, setSlot, lineButtons }),
    [sheetTab, hasLine, slot, lineButtons],
  )
  const places = usePlaces()
  const [failure, setFailure] = useState<ReadFailure | null>(null)
  // Each line gets a panel of its own, so no trim or chart place outlives it.
  const lines = useRef(0)
  const openTrack = useCallback((track: OpenedTrack, code: TrackCode) => {
    lines.current += 1
    setLine({ kind: 'file', track, code, key: lines.current })
    setDrawMode(false)
    setTab('line')
  }, [])

  const toggleDrawing = async () => {
    setTab('line')
    if (line?.kind === 'drawn') return setDrawMode(!drawing)
    const before = lines.current
    const code = line?.code ?? (await import('./track/trackCode'))
    // A file opened, or a second press, while the code was on its way.
    if (lines.current !== before) return
    lines.current += 1
    setLine({ kind: 'drawn', code, key: lines.current })
    setDrawMode(true)
  }

  useEffect(() => saveMapView(mapView), [mapView])

  // Goes with any view, so it is no view of its own (spec 011).
  const [contours, setContours] = useState(() => loadContours())
  // Written when it is pressed, so nothing is kept of a switch never touched.
  const switchContours = (on: boolean) => {
    setContours(on)
    saveContours(on)
  }

  // Held sideways and narrow, the drawing panel needs the room of the filter and its note: the
  // filter is put aside until the drawing ends.
  const cramped = useMedia(PHONE_LOW)
  const putAside = drawing && cramped
  // What the map shows, which the picker, the layers, the panel and the legend all go by. With the
  // filter put aside that is Relief: a picker reading "Filter" over unmarked ground would say
  // nothing there matches (constitution I).
  const shownView: MapViewId = putAside && mapView === 'filter' ? 'relief' : mapView

  // What is set is kept while other views are picked. One view at a time, so it is never painted
  // over the slope colours, nor offered over the danger ones (spec 007, FR-001).
  const filter = useTerrainFilter(putAside)
  const pickMapView = (next: MapViewId) => {
    setMapView(next)
    // The tools of a line being drawn stay at hand.
    if (!drawing) setTab('view')
    if (next === 'filter') filter.show()
  }
  // While a line is drawn a tap adds a point, not a reading.
  const readout = readsPoints(shownView) && !drawing
  // The marked point: the one the link came with, then the one pinned on the map (spec 010).
  const [pinned, setPinned] = useState<LinkedPoint | null>(() =>
    readsPoints(mapView) ? readLinkedPoint(window.location.search) : null,
  )
  const point = readout ? pinned : null
  // A card docked at the bottom takes the place of the open filter.
  const { putAway } = filter
  const onPin = useCallback(
    (next: LinkedPoint | null) => {
      setPinned(next)
      if (next && window.matchMedia(DOCKED).matches) putAway()
    },
    [putAway],
  )
  // While an opened line keeps its place out of the hash, a point is kept out of the link too: it
  // would open elsewhere, and say a place on the line (spec 010, FR-008).
  const linkedPoint = useCallback(() => (map && isHashHeld(map) ? null : point), [map, point])
  // The picked view, not the one put aside.
  useAddress(map, mapView, filter.filter, linkedPoint)
  const filtering = shownView === 'filter'
  // Over colours on the ground the contour lines are drawn another way.
  const contoursFailed = useContourLayer(map, contours, !leavesGroundBare(shownView) && !filtering)
  const painted = useFilterLayer(map, filtering ? filter.filter : null)

  const Legend = legends[shownView]
  const pisteGrades = pisteGradesShown(shownView, line !== null)
  useSteadyGlaciers(map, shownView)
  const unknown = useUnknownGround(map, shownView, filter.filter)
  // Whether a place is in the sun, while the sun view is on: for the card of a point.
  const [light, setLight] = useState<{ at: LightAt } | null>(null)
  const onLight = useCallback((at: LightAt | null) => setLight(at && { at }), [])

  // The buttons of a line are in its tab on a computer, and what is said of a file is beside them.
  const toLine = useCallback(() => {
    if (window.matchMedia(ROOMY).matches) setTab('line')
  }, [])
  // Once they are where the next render puts them.
  const focusNext = useRef<string | null>(null)
  useEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus()
    focusNext.current = null
  })
  const removeLine = useCallback(
    (from: string) => {
      setLine(null)
      if (!desk) setTab('view')
      setDrawMode(false)
      setFailure(null)
      focusNext.current = from
    },
    [desk],
  )
  // The drawn points live in their component; this is how many there are.
  const drawnPoints = useRef(0)
  const countDrawn = useCallback((points: number) => {
    drawnPoints.current = points
  }, [])
  // One point is not a line yet.
  const hasDrawnLine = useCallback(() => drawnPoints.current > 1, [])

  const removeDrawn = useCallback(() => removeLine(DRAW_ID), [removeLine])
  const stopDrawing = useCallback(() => {
    setDrawMode(false)
    document.getElementById(DRAW_ID)?.focus()
  }, [])
  // No panel without its line: taking it away takes the line's data with it.
  const fail = useCallback(() => {
    setLine(null)
    if (desk) setTab('line')
    else setTab('view')
    setDrawMode(false)
    setFailure('unreadable')
  }, [desk])

  return (
    <main className="app" data-theme="dark">
      <MapView
        view={shownView}
        pisteGrades={pisteGrades}
        point={point}
        onMap={setMap}
        onCannotDraw={() => setCannotDraw(true)}
      />
      <header className="chrome chrome--top">
        <MapViewPicker
          value={shownView}
          onChange={pickMapView}
          unavailable={putAside ? 'filter' : undefined}
          contours={contours}
          contoursFailed={contoursFailed}
          onContours={switchContours}
          map={map}
        />
        {!desk && (
          <SheetTabContext value={tabs}>
            <LineButtons />
          </SheetTabContext>
        )}
      </header>
      {createPortal(
        <>
          <DrawButton pressed={drawing} replaces={line?.kind === 'file'} onDraw={toggleDrawing} />
          <OpenTrack
            onReading={toLine}
            onOpen={openTrack}
            failure={failure}
            onFailure={setFailure}
            drawn={line?.kind === 'drawn'}
            opened={line?.kind === 'file'}
            hasDrawnLine={hasDrawnLine}
          />
        </>,
        lineButtons,
      )}
      <SearchBox map={map} places={tall ? places : null} />
      <Compass map={map} />
      <MapTools map={map} />
      <MapScale map={map} />
      {/* After the compass and the buttons by it, which its card may cover on a small screen; before
          the panels and legends, which cover it. */}
      {readout && (
        <PointReadout
          map={map}
          view={shownView}
          pinned={pinned}
          onPin={onPin}
          lightAt={light?.at}
        />
      )}
      <SheetTabContext value={tabs}>
        {filtering && (
          <TerrainFilterPanel
            state={filter}
            map={map}
            point={linkedPoint}
            view={
              filterHook
                ? {
                    tiles: filterHook.tiles,
                    distant: filterHook.distant === true,
                    estimate: filterHook.estimate === true,
                  }
                : painted
            }
            line={line !== null}
            unknown={unknown}
          />
        )}
        {Legend && (
          <Legend
            map={map}
            drawing={drawing}
            onLight={onLight}
            pisteGrades={pisteGrades}
            unknown={unknown}
          />
        )}
        {line?.kind === 'file' && (
          <line.code.TrackPanel
            key={line.key}
            map={map}
            track={line.track}
            onRemove={() => removeLine(OPEN_TRACK_ID)}
            onFail={fail}
            filtered={filtering}
            plain={shownView === 'avalanche' || filtering}
          />
        )}
        {line?.kind === 'drawn' && (
          <line.code.DrawnLine
            key={line.key}
            map={map}
            drawing={drawing}
            onDone={stopDrawing}
            onRemove={removeDrawn}
            onCount={countDrawn}
            filtered={filtering}
            plain={shownView === 'avalanche' || filtering}
          />
        )}
        {sheetTab === 'line' && !line && <NoLineSheet map={map} />}
        {sheetTab === 'places' && (
          <PlacesSheet map={map} places={places} onGo={() => !desk && setTab('view')} />
        )}
        {sheetTab && <SheetTabs view={shownView} tab={sheetTab} onTab={setTab} />}
      </SheetTabContext>
      <MapLost map={map} cannotDraw={cannotDraw} />
    </main>
  )
}
