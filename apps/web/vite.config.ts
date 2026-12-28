import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { perfPage } from './perf/plugin.ts'
import { basemapData, forestData, slopeData } from './vite-plugin-slope-data.ts'

export default defineConfig({
  plugins: [
    react(),
    slopeData(),
    basemapData(),
    forestData(),
    process.env.UBAC_PERF === '1' && perfPage(),
  ],
  resolve: { alias: { fflate: fileURLToPath(new URL('./no-fflate.ts', import.meta.url)) } },
  build: { target: 'es2023', sourcemap: true },
  // Lightning CSS, which Vite ships and already minifies with, also writes out the named
  // breakpoints of styles/breakpoints.css.
  css: { transformer: 'lightningcss', lightningcss: { drafts: { customMedia: true } } },
  server: { port: 5173 },
})
