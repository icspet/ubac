import { isTilted, TILT_PITCH, TURN_MS } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'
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

  useEffect(() => {
    if (!map) return
    const read = () => setTilted(isTilted(map.getPitch()))
    read()
    map.on('pitch', read)
    return () => {
      map.off('pitch', read)
    }
  }, [map])

  const press = () => {
    if (!map) return
    map.easeTo({
      pitch: isTilted(map.getPitch()) ? 0 : TILT_PITCH,
      duration: motionQuery().matches ? 0 : TURN_MS,
    })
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
      <div className="map-tools__status" role="status" data-location-status>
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
