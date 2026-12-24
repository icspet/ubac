/** The least gap the card and its forecast detail keep to each other and to the screen's edges. */
export const EDGE = 8

/**
 * Puts the forecast detail where it fits on the screen and leaves its "i" to press: first on the
 * side of the card away from the point, then across the card, then beside the button. Where it fits
 * nowhere it takes the taller side of the button and scrolls.
 */
export function placeDetail(panel: HTMLElement, button: HTMLElement) {
  const card = panel.closest('.readout__card')
  const mark = panel.closest('.readout')?.querySelector('.readout__mark')
  if (!card || !mark) return
  panel.style.maxHeight = ''
  const c = card.getBoundingClientRect()
  const b = button.getBoundingClientRect()
  const { offsetWidth: w, offsetHeight: h } = panel
  const { innerWidth: width, innerHeight: height } = window
  const clamp = (at: number, size: number, room: number) =>
    Math.max(EDGE, Math.min(at, room - size - EDGE))
  const tall = height - 2 * EDGE
  const left = clamp(c.left, w, width)
  const middle = clamp(b.top + b.height / 2 - h / 2, Math.min(h, tall), height)
  const above = { left, top: c.top - EDGE - h, height: h }
  const under = { left, top: c.bottom + EDGE, height: h }
  const places = [
    ...(c.top > mark.getBoundingClientRect().top ? [under, above] : [above, under]),
    { left, top: b.bottom + EDGE, height: h },
    { left, top: b.top - EDGE - h, height: h },
    // Beside the button the whole screen is free, so a long text only scrolls there.
    { left: b.right + EDGE, top: middle, height: Math.min(h, tall) },
    { left: b.left - EDGE - w, top: middle, height: Math.min(h, tall) },
  ]
  let at = places.find(
    (p) =>
      p.left >= EDGE &&
      p.left + w <= width - EDGE &&
      p.top >= EDGE &&
      p.top + p.height <= height - EDGE,
  )
  if (!at) {
    const over = b.top - 2 * EDGE
    const below = height - b.bottom - 2 * EDGE
    const room = Math.max(over, below)
    at = { left, top: below > over ? b.bottom + EDGE : EDGE, height: room }
  }
  if (at.height < h) panel.style.maxHeight = `${at.height}px`
  panel.style.left = `${at.left - c.left}px`
  panel.style.top = `${at.top - c.top}px`
}
