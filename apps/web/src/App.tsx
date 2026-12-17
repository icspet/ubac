import type { ViewName } from '@ubac/map-engine'
import { useEffect, useState } from 'react'
import { MapView } from './map/MapView'
import { Brand } from './ui/Brand'
import { LayerToggle } from './ui/LayerToggle'
import { loadSlopeVisible, saveSlopeVisible } from './ui/layerState'
import { SlopeLegend } from './ui/SlopeLegend'
import { ViewSwitcher } from './ui/ViewSwitcher'

export function App() {
  const [view, setView] = useState<ViewName>('europe')
  const [slope, setSlope] = useState(loadSlopeVisible)

  useEffect(() => saveSlopeVisible(slope), [slope])

  return (
    <main className="app" data-theme="dark">
      <MapView view={view} slope={slope} />
      <header className="chrome chrome--top">
        <Brand />
        <LayerToggle pressed={slope} onChange={setSlope} />
      </header>
      {slope && <SlopeLegend />}
      <footer className="chrome chrome--bottom">
        <ViewSwitcher value={view} onChange={setView} />
      </footer>
    </main>
  )
}
