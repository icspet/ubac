import { EDGE } from '../ui/placeDetail'

/**
 * The details of the charts open over their "i". Where the top row would cover them, they go under
 * the panel of the line instead, over the map, and never past the foot of the screen.
 */
export function placeChartInfo(details: HTMLElement) {
  const panel = details.closest('.track-panel')
  const topRow = document.querySelector('.chrome--top')
  const from = details.offsetParent
  if (!panel || !topRow || !from || !details.closest('.steep-key')) return
  details.style.bottom = ''
  const top = from.getBoundingClientRect().top - EDGE - details.offsetHeight
  if (top >= topRow.getBoundingClientRect().bottom + EDGE) return
  const under = Math.min(
    panel.getBoundingClientRect().bottom + EDGE + details.offsetHeight,
    window.innerHeight - EDGE,
  )
  details.style.bottom = `${from.getBoundingClientRect().bottom - under}px`
}
