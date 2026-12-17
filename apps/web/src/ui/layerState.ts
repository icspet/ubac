const SLOPE_KEY = 'ubac:layer:slope'

/** Reads the saved slope state. Private mode or a blocked store means off, never a crash. */
export function loadSlopeVisible(storage: Pick<Storage, 'getItem'> = window.localStorage): boolean {
  try {
    return storage.getItem(SLOPE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveSlopeVisible(
  visible: boolean,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(SLOPE_KEY, visible ? '1' : '0')
  } catch {
    // Not persisted; the toggle still works for this session.
  }
}
