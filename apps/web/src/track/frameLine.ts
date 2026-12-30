import { FLIGHT } from '@ubac/map-engine'
import { backInRoom, cameraForTrack, type TrackLines } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { measureInset, SHOW_MS } from '../map/inset'
import { motionQuery } from '../media'
import { unlinked } from './holdHash'

/** Points of the line looked at to see where it landed. */
const SAMPLES = 200
const PRESSES = ['pointerdown', 'wheel'] as const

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
  // The camera was worked out for ground that goes on rising past the line. Where it does not, the
  // line lands higher up, under the panel: that is known once the ground is read.
  const settle = () => {
    leave()
    if (!panel.isConnected) return
    const points = lines.flat()
    const step = Math.ceil(points.length / SAMPLES)
    const spots = points
      .filter((_, i) => i % step === 0)
      .map(([lng, lat]) => map.project([lng, lat]))
    // Measured again: a glacier in sight adds its note to the legend.
    const room = measureInset(panel.getBoundingClientRect(), size.width, size.height)
    const back = backInRoom(spots, size, room)
    if (!back) return
    unlinked(map, () =>
      map.easeTo({
        center: map.getCenter(),
        zoom: map.getZoom() + back.zoom,
        offset: back.offset,
        duration: duration && SHOW_MS,
      }),
    )
  }
  const wait = () => {
    map.once('idle', settle)
    map.once('movestart', leave)
  }
  // A press on the map, or any other move of it, leaves the camera where the user has it. A press
  // stops a flight half way with no move of its own.
  const leave = () => {
    map.off('moveend', wait)
    map.off('idle', settle)
    map.off('movestart', leave)
    for (const type of PRESSES) container.removeEventListener(type, leave, true)
  }

  // The link must not take the place of the line; it follows the view again once the user
  // moves the map.
  unlinked(map, () => {
    if (duration === 0) map.jumpTo(target)
    // Named as a flight, so that the colours and the shading wait for its end.
    else map.flyTo({ ...target, duration, essential: true }, { [FLIGHT]: target })
  })
  for (const type of PRESSES) container.addEventListener(type, leave, true)
  if (map.isMoving()) map.once('moveend', wait)
  else wait()
}
