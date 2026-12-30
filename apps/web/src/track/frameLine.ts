import { FLIGHT } from '@ubac/map-engine'
import { backInRoom, cameraForTrack, type TrackLines } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { measureInset, SHOW_MS } from '../map/inset'
import { onceLanded } from '../map/landed'
import { motionQuery } from '../media'
import { unlinked } from './holdHash'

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
  unlinked(map, () => {
    if (duration === 0) map.jumpTo(target)
    // Named as a flight, so that the colours and the shading wait for its end.
    else map.flyTo({ ...target, duration, essential: true }, { [FLIGHT]: target })
  })
  // The camera was worked out for ground that goes on rising past the line. Where it does not, the
  // line lands higher up, under the panel.
  onceLanded(map, () => {
    if (!panel.isConnected) return
    const points = lines.flat()
    const step = Math.ceil(points.length / SAMPLES)
    const spots = points
      .filter((_, i) => i % step === 0)
      .map(([lng, lat]) => map.project([lng, lat]))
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
  })
}
