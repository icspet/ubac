import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { slopeData } from './vite-plugin-slope-data'

export default defineConfig({
  plugins: [react(), slopeData()],
  build: { target: 'es2023', sourcemap: true },
  server: { port: 5173 },
})
