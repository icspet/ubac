import {
  type CameraState,
  FLIGHT,
  FLIGHT_MS,
  isTilted,
  sameCamera,
  TURN_MS,
} from '@ubac/map-engine'
import { type TrackLines, viewFromTop } from '@ubac/map-engine/track'
import { LngLat, type Map as MapLibreMap } from 'maplibre-gl'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { cameraOf } from '../map/cameraOf'
import { followCamera } from '../map/followCamera'
import { measureInset } from '../map/inset'
import { motionQuery } from '../media'
import { frameLine } from './frameLine'
import { holdHash } from './holdHash'

/** Marks the events of the flight up, so that no other move is taken for it. */
const MARK = 'ubacFromTop'
/**
 * Under this zoom the terrain loaded is too coarse to stand on: it rounds summits off by hundreds
 * of metres.
 */
const GROUND_ZOOM = 12

/** The camera at the top of the line, looking down it. Null when the line cannot say. */
function topCamera(
  map: MapLibreMap,
  panel: HTMLElement,
  relief: TrackLines,
  /** Whether the terrain loaded is that of the destination. */
  settled: boolean,
) {
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  const inset = measureInset(panel.getBoundingClientRect(), width, height)
  // Degrees from the middle of the screen down to the foot of what the panel leaves free.
  const focal = height / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360)
  const below = (Math.atan((height / 2 - inset.bottom) / focal) * 180) / Math.PI
  const trusted = settled || map.getZoom() >= GROUND_ZOOM
  const view = viewFromTop(
    relief,
    // Zero is what the map says where it has no terrain data.
    (lng, lat) => (trusted && map.queryTerrainElevation([lng, lat])) || null,
    below,
  )
  if (!view) return null
  const camera = map.calculateCameraOptionsFromTo(
    LngLat.convert(view.from),
    view.fromAltitude,
    LngLat.convert(view.to),
    view.toAltitude,
  )
  const [lng, lat] = view.to
  const destination: CameraState = {
    lng,
    lat,
    zoom: camera.zoom as number,
    pitch: camera.pitch as number,
    bearing: camera.bearing as number,
  }
  const data = {
    [MARK]: true,
    // Named as a flight, so that the colours and the shading wait for its end.
    [FLIGHT]: { center: view.to, zoom: destination.zoom, pitch: destination.pitch },
  }
  return { camera, destination, data }
}

/** Makes the move without the link taking the place of the line. */
function unlinked(map: MapLibreMap, move: () => void) {
  const release = holdHash(map)
  try {
    move()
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
    const up = (settled: boolean) =>
      panel.current && latest.current
        ? topCamera(map, panel.current, latest.current, settled)
        : null
    // The fine terrain of the destination is there: the camera is put right, once.
    const correct = () => {
      map.off('movestart', cancel)
      const next = up(true)
      if (!next || sameCamera(next.destination, cameraOf(map))) return
      follower.expect(next.destination)
      unlinked(map, () =>
        map.easeTo(
          { ...next.camera, duration: motionQuery().matches ? 0 : TURN_MS, essential: true },
          next.data,
        ),
      )
    }
    // Never once the map has been moved by someone else.
    const cancel = () => {
      map.off('idle', correct)
    }
    let corrected = false
    const follower = followCamera(
      map,
      MARK,
      () => setOn(false),
      () => {
        if (corrected) return
        corrected = true
        map.once('movestart', cancel)
        map.once('idle', correct)
        map.triggerRepaint()
      },
    )
    // Before the flight is expected: the end of an earlier move is not its own.
    map.stop()
    const first = up(false)
    if (first) {
      follower.expect(first.destination)
      unlinked(map, () => {
        if (motionQuery().matches) map.jumpTo(first.camera, first.data)
        else map.flyTo({ ...first.camera, duration: FLIGHT_MS, essential: true }, first.data)
      })
    }
    return () => {
      follower.stop()
      map.off('movestart', cancel)
      cancel()
    }
  }, [map, on, panel])

  const press = () => {
    if (!map || !panel.current) return
    if (!on) {
      // On the way back the camera is between the two: what it was before is what is kept.
      if (!before.current || !map.isMoving()) before.current = cameraOf(map)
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
