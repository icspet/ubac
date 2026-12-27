import { FLIGHT } from '@ubac/map-engine'
import { cameraForTrack, type TrackLines } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { measureInset } from '../map/inset'
import { motionQuery } from '../media'
import { holdHash } from './holdHash'

/** Flies to where a whole line is seen, clear of the panel, or jumps there under reduced motion. */
export function frameLine(
  map: MapLibreMap,
  panel: HTMLElement,
  lines: TrackLines,
  view: Parameters<typeof cameraForTrack>[3],
) {
  const container = map.getContainer()
  const size = { width: container.clientWidth, height: container.clientHeight }
  const { duration, ...target } = cameraForTrack(
    lines,
    size,
    measureInset(panel.getBoundingClientRect(), size.width, size.height),
    view,
    motionQuery().matches,
  )
  // The link must not take the place of the line; it follows the view again once the user
  // moves the map.
  const release = holdHash(map)
  try {
    if (duration === 0) map.jumpTo(target)
    // Named as a flight, so that the colours and the shading wait for its end.
    else map.flyTo({ ...target, duration, essential: true }, { [FLIGHT]: target })
  } finally {
    release()
  }
}
