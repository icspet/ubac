import { isTilted, TILT_PITCH, TURN_MS } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { motionQuery } from '../media'
import { Icon } from './Icon'
import { LOCATION_MESSAGES, useLocation } from './useLocation'

interface Props {
  map: MapLibreMap | null
}

/** Flat or tilted, with one press. It says what the map is, however it got there. */
function TiltButton({ map }: Props) {
  // `pitch` fires every frame of a tilt; React renders only when the answer changes.
  const [tilted, setTilted] = useState(false)

  /** What a press left to do when the map stops moving. */
  const queued = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!map) return
    const read = () => setTilted(isTilted(map.getPitch()))
    read()
    map.on('pitch', read)
    return () => {
      map.off('pitch', read)
    }
  }, [map])

  // A tilt would stop a flight on its way: it waits for the map to rest.
  const turn = (target: MapLibreMap) => {
    if (target.isMoving()) {
      // After what ends this move: another flight may be starting.
      queued.current = () => queueMicrotask(() => turn(target))
      target.once('moveend', queued.current)
      return
    }
    queued.current = null
    target.easeTo({
      pitch: isTilted(target.getPitch()) ? 0 : TILT_PITCH,
      duration: motionQuery().matches ? 0 : TURN_MS,
    })
  }

  const press = () => {
    if (!map) return
    // A second press while one waits takes it back.
    if (queued.current) {
      map.off('moveend', queued.current)
      queued.current = null
    } else turn(map)
  }

  return (
    <button
      type="button"
      className="tilt-button icon-button surface"
      aria-pressed={tilted}
      onClick={press}
    >
      <Icon name="tilt" filled={tilted} />
      <span>3D</span>
    </button>
  )
}

/** The buttons beside the compass, and what "where I am" has to say. */
export function MapTools({ map }: Props) {
  const { press, shown, message } = useLocation(map)
  return (
    <>
      <div className="map-tools">
        <TiltButton map={map} />
        <button
          type="button"
          className="icon-button surface"
          aria-label="Show my location"
          aria-pressed={shown}
          aria-busy={message === 'looking'}
          onClick={press}
        >
          <Icon name="location" filled={shown} />
        </button>
      </div>
      <div className="map-tools__status" aria-live="polite" aria-atomic="true" data-location-status>
        {message === 'shown' ? (
          // The dot says it to the eye.
          <span className="visually-hidden">{LOCATION_MESSAGES.shown}</span>
        ) : (
          message && <p className="track-message__card surface">{LOCATION_MESSAGES[message]}</p>
        )}
      </div>
    </>
  )
}
