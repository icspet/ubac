import { compassLabel, compassRotation } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

interface Props {
  map: MapLibreMap | null
}

const LETTERS = [
  { id: 'n', text: 'N', x: 24, y: 8 },
  { id: 'e', text: 'E', x: 40, y: 24 },
  { id: 's', text: 'S', x: 24, y: 40 },
  { id: 'w', text: 'W', x: 8, y: 24 },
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
      button.current?.setAttribute('aria-label', compassLabel(bearing))
    }
    draw()
    map.on('rotate', draw)
    return () => {
      map.off('rotate', draw)
    }
  }, [map])

  const reset = () => {
    if (!map) return
    // resetNorth keeps the pitch. Without an animation when the user asks for less motion.
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    map.resetNorth(reduce ? { duration: 0 } : { duration: 400 })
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
          <path className="compass__tip" d="M24 15 L27 24 L21 24 Z" />
          <path className="compass__tail" d="M24 33 L27 24 L21 24 Z" />
        </g>
      </svg>
    </button>
  )
}
