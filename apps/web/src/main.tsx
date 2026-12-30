import '@fontsource/atkinson-hyperlegible-next/400.css'
import '@fontsource/atkinson-hyperlegible-next/700.css'
import '@fontsource/atkinson-hyperlegible-next/800.css'
import '@fontsource/atkinson-hyperlegible-mono/500.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import '@ubac/design-tokens/tokens.css'
import './app.css'

import { openRelief } from '@ubac/map-engine'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AppStopped } from './map/MapLost'
import { iconUrl } from './ui/icons'
import { watchLinks } from './ui/linkedLine'

function start() {
  openRelief(import.meta.env.VITE_DEM_BASE_URL)
  // Before the map, which would read the line's part of the address as a place.
  watchLinks()
  // The map credit's button is MapLibre's: its "i" is painted from ours (MapView.css).
  document.documentElement.style.setProperty('--icon-info', iconUrl('info'))

  const element = document.getElementById('root')
  if (!element) throw new Error('Missing #root')

  const root = createRoot(element, {
    onUncaughtError: (error, { componentStack }) => {
      console.error(error, componentStack)
      root.render(<AppStopped />)
    },
  })
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// Development and measuring builds only, on `?stats`. The public build leaves the whole file out,
// and `scripts/bundle-budget.mjs` checks it. The app waits for it, so that it sees every worker
// start. Not with a top-level `await`: it changes how the build is split, also without `?stats`.
if (
  (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS) &&
  new URLSearchParams(window.location.search).has('stats')
) {
  import('./dev/diagnostics').then(({ startDiagnostics }) => {
    startDiagnostics()
    start()
  })
} else start()
