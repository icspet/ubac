import type { ViewName } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'
import { MapView } from './map/MapView'
import { Brand } from './ui/Brand'
import { Compass } from './ui/Compass'
import { LayerToggle } from './ui/LayerToggle'
import { loadSlopeVisible, saveSlopeVisible } from './ui/layerState'
import { PointReadout } from './ui/PointReadout'
import { ReliefLegend } from './ui/ReliefLegend'
import { SearchBox } from './ui/SearchBox'
import { SlopeLegend } from './ui/SlopeLegend'
import { ViewSwitcher } from './ui/ViewSwitcher'

export function App() {
  const [view, setView] = useState<ViewName>('europe')
  const [slope, setSlope] = useState(loadSlopeVisible)
  const [map, setMap] = useState<MapLibreMap | null>(null)

  useEffect(() => saveSlopeVisible(slope), [slope])

  return (
    <main className="app" data-theme="dark">
      <MapView view={view} slope={slope} onMap={setMap} />
      <PointReadout map={map} />
      <header className="chrome chrome--top">
        <Brand />
        <LayerToggle pressed={slope} onChange={setSlope} />
        <SearchBox map={map} />
      </header>
      <Compass map={map} />
      {slope ? <SlopeLegend map={map} /> : <ReliefLegend />}
      <footer className="chrome chrome--bottom">
        <ViewSwitcher value={view} onChange={setView} />
      </footer>
    </main>
  )
}
