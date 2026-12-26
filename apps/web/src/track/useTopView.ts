import { type CameraState, FLIGHT, FLIGHT_MS, isTilted, sameCamera } from '@ubac/map-engine'
import { type TrackLines, viewFromTop } from '@ubac/map-engine/track'
import { LngLat, type Map as MapLibreMap } from 'maplibre-gl'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { cameraOf } from '../map/cameraOf'
import { measureInset } from '../map/inset'
import { motionQuery } from '../media'
import { frameLine } from './frameLine'
import { holdHash } from './holdHash'

/** Marks the events of the flight up, so that no other move is taken for it. */
const MARK = 'ubacFromTop'

/** The camera at the top of the line, looking down it. */
function flyUp(map: MapLibreMap, panel: HTMLElement, relief: TrackLines) {
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  const inset = measureInset(panel.getBoundingClientRect(), width, height)
  // Degrees from the middle of the screen down to the middle of what the panel leaves free.
  const below = Math.max(0, (inset.top - inset.bottom) / 2)
  const focal = height / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360)
  const view = viewFromTop(
    relief,
    // Zero is what the map says where it has no terrain data.
    (lng, lat) => map.queryTerrainElevation([lng, lat]) || null,
    (Math.atan(below / focal) * 180) / Math.PI,
  )
  if (!view) return
  const camera = map.calculateCameraOptionsFromTo(
    LngLat.convert(view.from),
    view.fromAltitude,
    LngLat.convert(view.to),
    view.toAltitude,
  )
  const data = {
    [MARK]: true,
    // Named as a flight, so that the colours and the shading wait for its end.
    [FLIGHT]: { center: view.to, zoom: camera.zoom, pitch: camera.pitch },
  }
  const release = holdHash(map)
  try {
    if (motionQuery().matches) map.jumpTo(camera, data)
    else map.flyTo({ ...camera, duration: FLIGHT_MS, essential: true }, data)
  } finally {
    release()
  }
}

/**
 * The view from the top of a line: whether the camera is there, and the button's press. Any other
 * move of the map, or a change of the line, leaves it.
 */
export function useTopView(
  map: MapLibreMap | null,
  panel: RefObject<HTMLElement | null>,
  /** The line with the elevations that tell which end is up, or null while they are not known. */
  relief: TrackLines | null,
  /** What leaves this view behind when it changes. */
  line: TrackLines,
  /** The usual framing, which the same button goes back to. */
  framing: { lines: () => TrackLines; uphill: number | null },
) {
  const [on, setOn] = useState(false)
  const latest = useRef(relief)
  latest.current = relief
  const before = useRef<CameraState | null>(null)
  const available = useMemo(
    () => relief !== null && viewFromTop(relief, () => null) !== null,
    [relief],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of the line is what leaves
  useEffect(() => setOn(false), [line])

  useEffect(() => {
    if (!map || !on) return
    let rest: CameraState | null = null
    const moved = (event: object) => {
      if (MARK in event) rest = cameraOf(map)
      else if (rest && !sameCamera(rest, cameraOf(map))) setOn(false)
    }
    map.on('moveend', moved)
    if (panel.current && latest.current) flyUp(map, panel.current, latest.current)
    return () => {
      map.off('moveend', moved)
    }
  }, [map, on, panel])

  const press = () => {
    if (!map || !panel.current) return
    if (!on) {
      before.current = cameraOf(map)
      return setOn(true)
    }
    setOn(false)
    const was = before.current
    frameLine(map, panel.current, framing.lines(), {
      // A file's line is seen looking up its slope; a map that was flat stays flat.
      bearing: was?.bearing ?? map.getBearing(),
      uphill: framing.uphill,
      ...(was && !isTilted(was.pitch) ? { pitch: 0 } : {}),
    })
  }

  return { on, available, press }
}
