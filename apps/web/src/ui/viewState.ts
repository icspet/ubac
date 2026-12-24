import {
  type CameraState,
  DEFAULT_TERRAIN_FILTER,
  filterQuery,
  formatCamera,
  type MapViewId,
  mapViews,
  readFilter,
  readView,
  type TerrainFilter,
} from '@ubac/map-engine'

const VIEW_KEY = 'ubac:view'
/** Holds the words of the address: `filterQuery`. */
const FILTER_KEY = 'ubac:filter'
/** '1' while the contour lines are on. */
const CONTOURS_KEY = 'ubac:contours'
/** The camera where the map last rested, as an address says it: `formatCamera`. */
const CAMERA_KEY = 'ubac:camera'
/** What the slope toggle saved before there were views. */
const OLD_SLOPE_KEY = 'ubac:layer:slope'

/** The query of the page's address, where a shared link says its view. */
const addressQuery = () => globalThis.location?.search ?? ''

/**
 * Reads the view to open: the one the address names, or else the saved one. An unknown value or a blocked store means Relief, never a crash. Reading
 * `window.localStorage` can throw by itself, so it happens inside the `try`.
 */
export function loadMapView(
  storage?: Pick<Storage, 'getItem'>,
  query: string = addressQuery(),
): MapViewId {
  const linked = readView(query)
  if (linked) return linked
  try {
    const store = storage ?? window.localStorage
    const saved = store.getItem(VIEW_KEY)
    if (saved === null) return store.getItem(OLD_SLOPE_KEY) === '1' ? 'slope' : 'relief'
    return mapViews.find((view) => view.id === saved)?.id ?? 'relief'
  } catch {
    return 'relief'
  }
}

export function saveMapView(view: MapViewId, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? window.localStorage).setItem(VIEW_KEY, view)
  } catch {
    // Not persisted; the picker still works for this session.
  }
}

/**
 * Reads the filter to open. A link to the Filter view says all of it. Otherwise it is the saved
 * one, and anything that was not saved by this app, or a blocked store, means the default.
 */
export function loadFilter(
  storage?: Pick<Storage, 'getItem'>,
  query: string = addressQuery(),
): TerrainFilter {
  if (readView(query) === 'filter') return readFilter(query)
  try {
    const saved = (storage ?? window.localStorage).getItem(FILTER_KEY)
    if (saved === null) return DEFAULT_TERRAIN_FILTER
    const filter = readFilter(saved)
    // Read in part is not read: only the very words that were written are taken.
    return filterQuery(filter) === saved ? filter : DEFAULT_TERRAIN_FILTER
  } catch {
    return DEFAULT_TERRAIN_FILTER
  }
}

export function saveFilter(filter: TerrainFilter, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? window.localStorage).setItem(FILTER_KEY, filterQuery(filter))
  } catch {
    // Not persisted; the panel still works for this session.
  }
}

/** Whether the contour lines were left on. Off by default, and with a blocked store. */
export function loadContours(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    return (storage ?? window.localStorage).getItem(CONTOURS_KEY) === '1'
  } catch {
    return false
  }
}

export function saveContours(on: boolean, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? window.localStorage).setItem(CONTOURS_KEY, on ? '1' : '0')
  } catch {
    // Not persisted; the switch still works for this session.
  }
}

/**
 * The saved camera, written as the hash of an address, or null: nothing saved, a value that is no
 * hash, or a blocked store. Its numbers are checked as a link's are, by `clampLocationHash` and by
 * MapLibre, which opens Europe on a bad one.
 */
export function loadCamera(storage?: Pick<Storage, 'getItem'>): string | null {
  try {
    const saved = (storage ?? window.localStorage).getItem(CAMERA_KEY)
    // Anything but a hash would be written to the address as a path.
    return saved?.startsWith('#') ? saved : null
  } catch {
    return null
  }
}

export function saveCamera(camera: CameraState, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? window.localStorage).setItem(CAMERA_KEY, formatCamera(camera))
  } catch {
    // Not persisted: the next bare address opens on Europe.
  }
}
