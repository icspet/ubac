/** What a worker of the map does. Each name is served in `map-worker-entry.ts`. */
export type MapWorkerName =
  'contours' | 'filter' | 'paths' | 'photo' | 'relief' | 'slope' | 'stations' | 'sun' | 'winter'

/**
 * A worker for one of the map's jobs. All are the same file, so that the code they share (images,
 * PNG, interpolation) is shipped once; the name says which job this one does.
 */
export const mapWorker = <Port>(name: MapWorkerName) =>
  new Worker(new URL('./map-worker-entry.ts', import.meta.url), {
    type: 'module',
    name,
  }) as unknown as Port
