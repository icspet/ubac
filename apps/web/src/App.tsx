import type { ViewName } from '@ubac/map-engine'
import { useState } from 'react'
import { MapView } from './map/MapView'
import { Brand } from './ui/Brand'
import { ViewSwitcher } from './ui/ViewSwitcher'

export function App() {
  const [view, setView] = useState<ViewName>('europe')

  return (
    <main className="app" data-theme="dark">
      <MapView view={view} />
      <header className="chrome chrome--top">
        <Brand />
      </header>
      <footer className="chrome chrome--bottom">
        <ViewSwitcher value={view} onChange={setView} />
      </footer>
    </main>
  )
}
