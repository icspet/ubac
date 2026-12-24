/** Gap kept to the card, the button and the edges of the screen. */
const EDGE = 8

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
  const left = clamp(c.left, w, width)
  const middle = clamp(b.top + b.height / 2 - h / 2, h, height)
  const above = { left, top: c.top - EDGE - h }
  const under = { left, top: c.bottom + EDGE }
  const places = [
    ...(c.top > mark.getBoundingClientRect().top ? [under, above] : [above, under]),
    { left: b.right + EDGE, top: middle },
    { left: b.left - EDGE - w, top: middle },
    { left, top: b.bottom + EDGE },
    { left, top: b.top - EDGE - h },
  ]
  let at = places.find(
    (p) =>
      p.left >= EDGE && p.left + w <= width - EDGE && p.top >= EDGE && p.top + h <= height - EDGE,
  )
  if (!at) {
    const over = b.top - 2 * EDGE
    const below = height - b.bottom - 2 * EDGE
    panel.style.maxHeight = `${Math.max(over, below)}px`
    at = { left, top: below > over ? b.bottom + EDGE : EDGE }
  }
  panel.style.left = `${at.left - c.left}px`
  panel.style.top = `${at.top - c.top}px`
}
