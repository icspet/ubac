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

openRelief(import.meta.env.VITE_DEM_BASE_URL)

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
