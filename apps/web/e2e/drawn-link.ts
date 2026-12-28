import { prepareLink } from '../../../packages/map-engine/src/track/link'
import { at } from './sloped-dem'

/** The link of an invented drawn line, by the Aneto, with a stretch that follows no path. */
export function drawnLink() {
  const line = [20, 120, 200, 280].map((row, i) => at(row, 256 + (i % 2) * 40))
  const made = prepareLink(
    {
      lines: [line],
      straight: [line.slice(1, 3)],
      drawn: true,
      paths: true,
    },
    '/',
  )()
  return made.url ?? ''
}
