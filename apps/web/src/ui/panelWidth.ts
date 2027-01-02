/** The panel of a computer, as wide as the user drags it (spec 022). Kept on the device. */
const WIDTH_KEY = 'ubac:panel-width'

/** The same as `--ubac-panel-width`, and what the panel needs for a line's figures in a row. */
export const PANEL_MIN = 360
/** Wider than this the words are lines too long to read. */
const PANEL_MOST = 640
/** From the middle of the screen: half of the compass, the room beside it and the left margin. */
const TO_MIDDLE = 56

/** As wide as it can be in this window: it stops before the compass. */
export const panelMax = (windowWidth: number) =>
  Math.max(PANEL_MIN, Math.min(PANEL_MOST, Math.round(windowWidth / 2) - TO_MIDDLE))

export const clampPanel = (width: number, windowWidth: number) =>
  Math.round(Math.min(Math.max(width, PANEL_MIN), panelMax(windowWidth)))

/** The narrowest from a store that is blocked or holds something else. */
export function loadPanelWidth(storage?: Pick<Storage, 'getItem'>): number {
  try {
    const saved = Number((storage ?? window.localStorage).getItem(WIDTH_KEY))
    return saved >= PANEL_MIN && saved <= PANEL_MOST ? saved : PANEL_MIN
  } catch {
    return PANEL_MIN
  }
}

export function savePanelWidth(width: number, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? window.localStorage).setItem(WIDTH_KEY, String(width))
  } catch {
    // Not kept; it stays as wide until the page is closed.
  }
}
