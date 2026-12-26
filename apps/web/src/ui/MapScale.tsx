import { mapScale } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motionQuery } from '../media'

/** In the stylesheet too: the box keeps this width, so that nothing beside it moves. */
const MAX_WIDTH = 120
const STEP_MS = 220

const scaleOf = (map: MapLibreMap) => mapScale(map.getZoom(), map.getCenter().lat, MAX_WIDTH)

/** The scale in the middle of the map, beside the map credit. Its bar follows every bit of zoom. */
export function MapScale({ map }: { map: MapLibreMap | null }) {
  const [place, setPlace] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (!map) return
    const element = document.createElement('div')
    element.className = 'maplibregl-ctrl map-scale'
    const control = { onAdd: () => element, onRemove: () => element.remove() }
    map.addControl(control, 'bottom-right')
    setPlace(element)
    return () => {
      map.removeControl(control)
      setPlace(null)
    }
  }, [map])

  return map && place && createPortal(<Bar map={map} />, place)
}

function Bar({ map }: { map: MapLibreMap }) {
  // React renders when the distance changes; the width, every frame of a zoom, goes past it.
  const [scale, setScale] = useState(() => scaleOf(map))
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let { metres, width } = { metres: 0, width: 0 }
    const read = () => {
      const next = scaleOf(map)
      if (!bar.current || (next.width === width && next.metres === metres)) return
      bar.current.style.width = `${next.width}px`
      if (next.metres !== metres) {
        setScale(next)
        // From the length it had to the new one, instead of a jump.
        if (metres && !motionQuery().matches) {
          bar.current.animate([{ scale: `${width / next.width} 1` }, { scale: '1 1' }], {
            duration: STEP_MS,
            easing: 'ease-out',
          })
        }
      }
      metres = next.metres
      width = next.width
    }
    read()
    // A move north or south changes the scale as well.
    map.on('move', read)
    return () => {
      map.off('move', read)
    }
  }, [map])

  const { unit, half, full } = scale
  return (
    <div
      ref={bar}
      className="map-scale__bar"
      role="img"
      aria-label={`Map scale: the bar is ${full} ${unit}`}
    >
      <span className="map-scale__unit">{unit}</span>
      <span key={`half ${half}`} className="map-scale__half">
        {half}
      </span>
      <span key={`full ${full}`} className="map-scale__full">
        {full}
      </span>
    </div>
  )
}
