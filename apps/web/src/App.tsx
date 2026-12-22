import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useState } from 'react'
import { MapView } from './map/MapView'
import type { OpenedTrack, ReadFailure } from './track/trackCode'
import { Brand } from './ui/Brand'
import { Compass } from './ui/Compass'
import { LayerToggle } from './ui/LayerToggle'
import { loadSlopeVisible, saveSlopeVisible } from './ui/layerState'
import { OPEN_TRACK_ID, OpenTrack, type TrackCode } from './ui/OpenTrack'
import { PointReadout } from './ui/PointReadout'
import { ReliefLegend } from './ui/ReliefLegend'
import { SearchBox } from './ui/SearchBox'
import { SlopeLegend } from './ui/SlopeLegend'
import { useViewAt } from './ui/useViewAt'
import { ViewSwitcher } from './ui/ViewSwitcher'

export function App() {
  const [slope, setSlope] = useState(loadSlopeVisible)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [view, pickView] = useViewAt(map)

  // The open line lives here and nowhere else: not in storage, not in the link.
  const [opened, setOpened] = useState<{ track: OpenedTrack; code: TrackCode } | null>(null)
  const [failure, setFailure] = useState<ReadFailure | null>(null)
  const openTrack = useCallback(
    (track: OpenedTrack, code: TrackCode) => setOpened({ track, code }),
    [],
  )

  useEffect(() => saveSlopeVisible(slope), [slope])

  const removeLine = () => {
    setOpened(null)
    setFailure(null)
    document.getElementById(OPEN_TRACK_ID)?.focus()
  }

  return (
    <main className="app" data-theme="dark">
      <MapView slope={slope} onMap={setMap} />
      <PointReadout map={map} />
      <header className="chrome chrome--top">
        <Brand />
        <LayerToggle pressed={slope} onChange={setSlope} />
        <OpenTrack onOpen={openTrack} failure={failure} onFailure={setFailure} />
        <SearchBox map={map} />
      </header>
      <Compass map={map} />
      {slope ? <SlopeLegend map={map} /> : <ReliefLegend />}
      {opened && (
        <opened.code.TrackPanel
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
