import { compassLabel, compassRotation, TURN_MS } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { motionQuery } from '../media'

interface Props {
  map: MapLibreMap | null
}

const LETTERS = [
  { id: 'n', text: 'N', x: 24, y: 7 },
  { id: 'e', text: 'E', x: 41, y: 24 },
  { id: 's', text: 'S', x: 24, y: 41 },
  { id: 'w', text: 'W', x: 7, y: 24 },
]

/**
 * Round compass button. The letters never move; only the needle turns with the map bearing.
 * On `rotate` it writes the needle's `transform` and the accessible name straight to the DOM, so
 * React does not render per frame.
 */
export function Compass({ map }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const needle = useRef<SVGGElement>(null)

  useEffect(() => {
    if (!map) return
    const draw = () => {
      const bearing = map.getBearing()
      needle.current?.style.setProperty('transform', `rotate(${compassRotation(bearing)}deg)`)
      const label = compassLabel(bearing)
      // Screen readers may announce every write, so only write when the name changes.
      if (button.current && button.current.getAttribute('aria-label') !== label)
        button.current.setAttribute('aria-label', label)
    }
    draw()
    map.on('rotate', draw)
    return () => {
      map.off('rotate', draw)
    }
  }, [map])

  const reset = () => {
    if (!map) return
    // resetNorth keeps the pitch, and it does not animate when the user asks for less motion.
    const reduce = motionQuery().matches
    map.resetNorth(reduce ? { duration: 0 } : { duration: TURN_MS })
  }

  return (
    <button
      ref={button}
      type="button"
      className="compass surface"
      aria-label={compassLabel(0)}
      onClick={reset}
    >
      <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
        <g className="compass__letters">
          {LETTERS.map((l) => (
            <text
              key={l.id}
              className={`compass__letter${l.id === 'n' ? ' compass__letter--north' : ''}`}
              x={l.x}
              y={l.y}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {l.text}
            </text>
          ))}
        </g>
        <g ref={needle} className="compass__needle">
          <path className="compass__tip" d="M24 16 L27 24 L21 24 Z" />
          <path className="compass__tail" d="M24 32 L27 24 L21 24 Z" />
        </g>
      </svg>
    </button>
  )
}
