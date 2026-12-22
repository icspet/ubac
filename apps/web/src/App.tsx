import type { MapViewId } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ComponentType, useCallback, useEffect, useRef, useState } from 'react'
import { MapView } from './map/MapView'
import type { OpenedTrack, ReadFailure } from './track/trackCode'
import { AvalancheView } from './ui/AvalancheView'
import { Brand } from './ui/Brand'
import { Compass } from './ui/Compass'
import { ElevationLegend } from './ui/ElevationLegend'
import { MapViewPicker } from './ui/MapViewPicker'
import { OPEN_TRACK_ID, OpenTrack, type TrackCode } from './ui/OpenTrack'
import { PointReadout } from './ui/PointReadout'
import { ReliefLegend } from './ui/ReliefLegend'
import { SearchBox } from './ui/SearchBox'
import { SlopeLegend } from './ui/SlopeLegend'
import { useViewAt } from './ui/useViewAt'
import { ViewSwitcher } from './ui/ViewSwitcher'
import { loadMapView, saveMapView } from './ui/viewState'

/** What each map view shows in the legend's place. */
const legends: Record<MapViewId, ComponentType<{ map: MapLibreMap | null }>> = {
  relief: ReliefLegend,
  slope: SlopeLegend,
  elevation: ElevationLegend,
  avalanche: AvalancheView,
}

export function App() {
  const [mapView, setMapView] = useState(() => loadMapView())
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [view, pickView] = useViewAt(map)

  // The open line lives here and nowhere else: not in storage, not in the link.
  const [opened, setOpened] = useState<{ track: OpenedTrack; code: TrackCode; key: number } | null>(
    null,
  )
  const [failure, setFailure] = useState<ReadFailure | null>(null)
  // Each file gets a panel of its own, so no trim or chart place outlives its line.
  const files = useRef(0)
  const openTrack = useCallback((track: OpenedTrack, code: TrackCode) => {
    files.current += 1
    setOpened({ track, code, key: files.current })
  }, [])

  useEffect(() => saveMapView(mapView), [mapView])

  const Legend = legends[mapView]

  const removeLine = () => {
    setOpened(null)
    setFailure(null)
    document.getElementById(OPEN_TRACK_ID)?.focus()
  }

  return (
    <main className="app" data-theme="dark">
      <MapView view={mapView} onMap={setMap} />
      {/* A slope figure next to a danger level would read as one forecast (spec 007, FR-001). */}
      {mapView !== 'avalanche' && <PointReadout map={map} />}
      <header className="chrome chrome--top">
        <Brand />
        <MapViewPicker value={mapView} onChange={setMapView} />
        <OpenTrack onOpen={openTrack} failure={failure} onFailure={setFailure} />
        <SearchBox map={map} />
      </header>
      <Compass map={map} />
      <Legend map={map} />
      {opened && (
        <opened.code.TrackPanel
          key={opened.key}
          map={map}
          track={opened.track}
          onRemove={removeLine}
          onFail={() => {
            // No panel without its line: taking it away takes the line's data with it.
            setOpened(null)
            setFailure('unreadable')
          }}
        />
      )}
      <footer className="chrome chrome--bottom">
        <ViewSwitcher value={view} onChange={pickView} />
      </footer>
    </main>
  )
}
