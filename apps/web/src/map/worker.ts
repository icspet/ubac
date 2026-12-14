import { config } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

/**
 * MapLibre resolves its worker at runtime with `new URL('./maplibre-gl-worker.mjs',
 * import.meta.url)`. No bundler can see through that, so Vite never emits the file and
 * the worker fails to load: the style parses, `style.load` fires, and the map then
 * renders nothing at all. Point MapLibre at the URL Vite does emit.
 */
export function configureWorker(): void {
  config.WORKER_URL = workerUrl
}
