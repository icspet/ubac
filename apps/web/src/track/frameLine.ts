import { FLIGHT } from '@ubac/map-engine'
import { cameraForTrack, type TrackLines } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { measureInset, SHOW_MS } from '../map/inset'
import { motionQuery } from '../media'
import { holdHash } from './holdHash'

/** Points of the line looked at to see where it landed. */
const SAMPLES = 200

/** Flies to where a whole line is seen, clear of the panel, or jumps there under reduced motion. */
export function frameLine(
  map: MapLibreMap,
  panel: HTMLElement,
  lines: TrackLines,
  view: Parameters<typeof cameraForTrack>[3],
) {
  const container = map.getContainer()
  const size = { width: container.clientWidth, height: container.clientHeight }
  const inset = measureInset(panel.getBoundingClientRect(), size.width, size.height)
  const { duration, ...target } = cameraForTrack(lines, size, inset, view, motionQuery().matches)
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
  // The camera was worked out for ground that goes on rising past the line. Where it does not, the
  // line lands higher up, under the panel: that is known once the ground is read.
  const settle = () => {
    map.off('movestart', leave)
    if (!panel.isConnected) return
    const points = lines.flat()
    const step = Math.ceil(points.length / SAMPLES)
    const ys = points.filter((_, i) => i % step === 0).map(([x, y]) => map.project([x, y]).y)
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
    // Measured again: a glacier in sight adds its note to the legend.
    const room = measureInset(panel.getBoundingClientRect(), size.width, size.height)
    const floor = size.height - room.bottom
    if (top >= room.top && bottom <= floor) return
    const zoom = Math.min(0, Math.log2(Math.max(1, floor - room.top) / (bottom - top)))
    const middle = size.height / 2
    const lands = ((top + bottom) / 2 - middle) * 2 ** zoom
    const releaseAgain = holdHash(map)
    map.easeTo({
      center: map.getCenter(),
      zoom: map.getZoom() + zoom,
      offset: [0, (room.top + floor) / 2 - middle - lands],
      duration: duration && SHOW_MS,
    })
    releaseAgain()
  }
  // Any other move, by the user or by another flight, keeps the camera where it goes.
  const leave = () => map.off('idle', settle)
  const wait = () => {
    map.once('idle', settle)
    map.once('movestart', leave)
  }
  if (map.isMoving()) map.once('moveend', wait)
  else wait()
}
