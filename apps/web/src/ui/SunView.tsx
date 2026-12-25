import {
  clockText,
  DAY_MINUTES,
  momentOf,
  type PlaceTime,
  placeTime,
  sunRelief,
} from '@ubac/map-engine'
import type { createSunLayer, Light, SunState } from '@ubac/map-engine/sun-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { Info } from './Info'
import { LoadingColours } from './LoadingColours'

/** Always on screen (spec 016, FR-006). */
export const SUN_NOTE =
  'Sun and shade from the terrain, an estimate. Clouds and trees are not counted. It does not describe the snow.'
const STEP_MINUTES = 10

export type LightAt = (lng: number, lat: number) => Light | undefined

const START: SunState = {
  status: 'loading',
  missing: false,
  incomplete: false,
  down: false,
  pictures: 0,
}

function now(): PlaceTime {
  const { day, minutes } = placeTime(new Date())
  return { day, minutes: Math.floor(minutes / STEP_MINUTES) * STEP_MINUTES }
}

/** The layer is there while this is mounted, and its code is loaded with it. */
function useSunLayer(
  map: MapLibreMap | null,
  at: Date,
  onLight: (lightAt: LightAt | null) => void,
) {
  const [state, setState] = useState(START)
  const [broken, setBroken] = useState(false)
  const layer = useRef<ReturnType<typeof createSunLayer>>(undefined)
  const latest = useRef(at)
  latest.current = at

  useEffect(() => {
    if (!map) return
    let dropped = false
    let pictures = START.pictures
    import('@ubac/map-engine/sun-layer')
      .then(({ createSunLayer }) => {
        if (dropped) return
        const made = createSunLayer(map, {
          getRelief: sunRelief,
          at: latest.current,
          onState: (next) => {
            setState((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
            if (next.pictures === pictures) return
            pictures = next.pictures
            // A new function, so that who asks hears that the answers have changed.
            onLight((lng, lat) => layer.current?.lightAt(lng, lat))
          },
        })
        layer.current = made
      })
      .catch((error) => {
        console.error('Cannot load the sun view:', error)
        if (!dropped) setBroken(true)
      })
    return () => {
      dropped = true
      layer.current?.destroy()
      layer.current = undefined
      onLight(null)
    }
  }, [map, onLight])

  const time = at.getTime()
  useEffect(() => layer.current?.setTime(new Date(time)), [time])

  return { ...state, broken, retry: () => layer.current?.retry() }
}

interface Props {
  map: MapLibreMap | null
  onLight: (lightAt: LightAt | null) => void
}

/** The legend of the sun view, with its day and hour. It opens on now, in the place's time. */
export function SunView({ map, onLight }: Props) {
  const [picked, setPicked] = useState(now)
  const at = momentOf(picked) ?? new Date()
  const { status, missing, incomplete, down, broken, retry } = useSunLayer(map, at, onLight)
  const failed = broken || status === 'failed'

  const said = failed
    ? 'Cannot compute sun and shade.'
    : status === 'far'
      ? 'Zoom in to see sun and shade'
      : [
          down && 'The sun is down.',
          incomplete &&
            status === 'shown' &&
            (missing ? 'Grey ground: no terrain data.' : 'Grey ground: too far to compute.'),
        ]
          .filter(Boolean)
          .join(' ')

  return (
    <section className="legend legend--sun surface" aria-label="Sun legend">
      <div className="legend__trouble">
        <p className="legend__status" role="status">
          {said}
        </p>
        {!broken && (failed || (missing && status === 'shown')) && (
          <button type="button" className="retry-button legend__retry" onClick={retry}>
            Try again
          </button>
        )}
      </div>
      <div className="sun-top">
        <div className="legend__head">
          <h2 className="legend__title">Sun</h2>
          <Info label="Sun details">
            <p className="legend__note">Hours are in Central European time.</p>
            <p className="legend__note">Mountains count up to 20 km towards the sun.</p>
            <p className="legend__note">Elevation data: Mapterhorn.</p>
          </Info>
          <LoadingColours
            state={!failed && status === 'loading' ? 'loading' : 'shown'}
            loading="Computing"
          />
        </div>
        <div className="sun-when">
          <input
            type="date"
            aria-label="Day"
            // It keeps what is being typed: put back at each key, "01" would lose its zero.
            defaultValue={picked.day}
            onChange={(e) => {
              const next = { ...picked, day: e.target.value }
              if (momentOf(next)) setPicked(next)
            }}
            // Left empty, it says again the day that is on the map.
            onBlur={(e) => {
              e.target.value = picked.day
            }}
          />
          {/* The slider says it to a screen reader. */}
          <span className="legend__figure" aria-hidden="true">
            {clockText(picked.minutes)}
          </span>
        </div>
      </div>
      <input
        type="range"
        className="sun-hour"
        aria-label="Hour"
        aria-valuetext={clockText(picked.minutes)}
        min={0}
        max={DAY_MINUTES - STEP_MINUTES}
        step={STEP_MINUTES}
        value={picked.minutes}
        onChange={(e) => setPicked({ ...picked, minutes: Number(e.target.value) })}
      />
      <ul className="legend__list sun-key">
        <li className="legend__row">
          <span className="legend__swatch sun-key__shade" />
          Shade
        </li>
        <li className="legend__row">
          <span className="legend__swatch sun-key__unknown" />
          Not computed
        </li>
      </ul>
      <p className="legend__note">{SUN_NOTE}</p>
    </section>
  )
}
