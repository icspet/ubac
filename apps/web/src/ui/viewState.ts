import { type MapViewId, mapViews } from '@ubac/map-engine'

const VIEW_KEY = 'ubac:view'
/** What the slope toggle saved before there were views. */
const OLD_SLOPE_KEY = 'ubac:layer:slope'

/**
 * Reads the saved view. An unknown value or a blocked store means Relief, never a crash. Reading
 * `window.localStorage` can throw by itself, so it happens inside the `try`.
 */
export function loadMapView(storage?: Pick<Storage, 'getItem'>): MapViewId {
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
