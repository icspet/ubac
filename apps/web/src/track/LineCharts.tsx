import { formatReadingElevation, formatSlope } from '@ubac/map-engine'
import type { LineProfile, ProfileColumn } from '@ubac/map-engine/profile'
import { formatDistance, formatKm } from '@ubac/map-engine/profile'
import { slopeClass } from '@ubac/map-engine/slope-class'
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
} from 'react'

/** Chart units; the drawing is stretched to the panel's width. */
const WIDTH = 1000
const HEIGHT = 100
/** The slope chart has a fixed scale, so two lines look alike; steeper than this is drawn at it. */
const TOP_DEGREES = 60
const CLASSES = [0, 30, 35, 40, 45] as const
const PAGE = 10
const INSET = 3
/** The strip with the terrain slope where the line's gradient is unknown, at the very top. */
const BAND = 12

const n = (value: number) => Math.round(value * 10) / 10

function paths({ columns, summary }: LineProfile) {
  const x = (metres: number) => (metres / summary.distance) * WIDTH
  const box = (c: ProfileColumn, height: number, floor = HEIGHT) =>
    `M${n(x(c.from))} ${n(floor)}v${-n(height)}h${n(x(c.to - c.from) + 0.5)}v${n(height)}z`

  let noSlope = ''
  const bands: Record<(typeof CLASSES)[number], string> = { 0: '', 30: '', 35: '', 40: '', 45: '' }
  let noElevation = ''
  let line = ''
  const known = columns.flatMap((c) => (c.elevation === null ? [] : [c.elevation]))
  const low = Math.min(...known)
  const span = Math.max(1, Math.max(...known) - low)
  let pen: number | null = null
  for (const c of columns) {
    // What is not known could be steeper: hatched, behind the line where there is one.
    if (c.slope === null || c.gradient === null || c.incomplete) noSlope += box(c, HEIGHT)
    // The ground is known there, and may be steep: its class stays, as a strip and not a height.
    if (c.slope !== null && c.gradient === null)
      bands[slopeClass(c.slope) ?? 0] += box(c, BAND, BAND)
    if (c.elevation === null) {
      noElevation += box(c, HEIGHT)
      pen = null
      continue
    }
    const at = `${n(x((c.from + c.to) / 2))} ${n(HEIGHT - 6 - ((c.elevation - low) / span) * (HEIGHT - 12))}`
    // Never joined across a gap or from one segment to the next.
    line += pen === c.segment ? `L${at}` : `M${at}h0.1`
    pen = c.segment
  }
  return { slopes: slopePaths(columns, x), bands, noSlope, noElevation, line }
}

/**
 * The line's own gradient as a line, in one path for each terrain slope class: each column draws
 * from halfway to the one before to halfway to the one after. Nothing is drawn across a gap.
 */
function slopePaths(columns: ProfileColumn[], x: (metres: number) => number) {
  const points = columns.map((c) => {
    if (c.slope === null || c.gradient === null) return null
    const up = Math.min(Math.abs(c.gradient), TOP_DEGREES) / TOP_DEGREES
    // Clear of both edges, so that flat ground still shows its whole stroke.
    const y = HEIGHT - INSET - up * (HEIGHT - 2 * INSET)
    return { x: x((c.from + c.to) / 2), y, slope: c.slope, segment: c.segment }
  })
  const slopes: Record<(typeof CLASSES)[number], string> = { 0: '', 30: '', 35: '', 40: '', 45: '' }
  points.forEach((here, i) => {
    if (!here) return
    const half = (other: (typeof points)[number] | undefined) =>
      other?.segment === here.segment
        ? `${n((here.x + other.x) / 2)} ${n((here.y + other.y) / 2)}`
        : null
    const at = `${n(here.x)} ${n(here.y)}`
    const before = half(points[i - 1])
    const after = half(points[i + 1])
    const path = before ? `M${before}L${at}` : `M${at}`
    slopes[slopeClass(here.slope) ?? 0] += after ? `${path}L${after}` : `${path}h0.1`
  })
  return slopes
}

function reading(column: ProfileColumn) {
  const distance = formatKm(column.distance)
  const elevation = column.elevation === null ? null : formatReadingElevation(column.elevation)
  const slope = column.slope === null ? null : `${formatSlope(column.slope)}°`
  const part = column.incomplete ? ', no data for part' : ''
  const gradient = gradientText(column.gradient)
  const spoken = [
    distance,
    elevation === null ? null : `elevation ${elevation}`,
    slope === null ? 'terrain slope unknown' : `terrain slope ${slope}${part}`,
    `line gradient ${gradient ?? 'unknown'}`,
  ]
  // Short, so that the readout never widens the panel: what is missing could be steeper.
  const atLeast = column.incomplete ? '≥ ' : ''
  return {
    spoken: spoken.filter(Boolean).join(', '),
    shown: [
      distance,
      elevation ?? '',
      `Line ${gradient ?? 'unknown'}`,
      slope === null ? 'Terrain unknown' : `Terrain ${atLeast}${slope}`,
    ],
  }
}

/** "12.3° down", along the way the line goes. */
function gradientText(degrees: number | null): string | null {
  if (degrees === null) return null
  const size = formatSlope(Math.abs(degrees))
  if (size === '0.0') return `${size}°`
  return `${size}° ${degrees < 0 ? 'down' : 'up'}`
}

function Gap({ id, d }: { id: string; d: string }) {
  return (
    <>
      <pattern id={id} width="24" height="10" patternUnits="userSpaceOnUse">
        <path className="chart__hatch" d="M0 10L24 0" vectorEffect="non-scaling-stroke" />
      </pattern>
      <path data-gap d={d} fill={`url(#${id})`} />
    </>
  )
}

interface Props {
  profile: LineProfile
  map: MapLibreMap | null
  /** The profile is of the line before: its place on the map may be off the line shown. */
  stale: boolean
  /** The key over the charts says what the colours are, on the map and here. */
  keyed: boolean
  /** Set to what reads a column, for a button outside the chart. */
  go: RefObject<((column: number) => void) | null>
}

/**
 * Elevation and slope along a line, followed by pointer, finger or arrow keys with a mark
 * on the map. Moving writes to the page directly: no React render (constitution V).
 */
export const LineCharts = memo(function LineCharts({ profile, map, stale, keyed, go }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLParagraphElement>(null)
  const marker = useRef<Marker | null>(null)
  const index = useRef(0)
  const { columns, summary } = profile
  const drawn = useMemo(() => paths(profile), [profile])

  const hide = () => {
    marker.current?.remove()
    marker.current = null
    cursor.current?.setAttribute('hidden', '')
  }
  // A new trim or another line: the old place is not on it. Until the chart is touched it reads
  // the start of the line, and says so, or its figures would pass for those of the whole line.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `columns` is what makes it stale
  useEffect(() => {
    index.current = 0
    read(0, 'Start ')
    cursor.current?.removeAttribute('hidden')
    return () => {
      hide()
      for (const span of readout.current?.children ?? []) span.textContent = ''
      root.current?.setAttribute('aria-valuenow', '0')
      root.current?.removeAttribute('aria-valuetext')
    }
  }, [columns, map])

  // biome-ignore lint/correctness/useExhaustiveDependencies: hides what `stale` made wrong
  useEffect(() => {
    if (stale) hide()
  }, [stale])

  /** Writes the reading of a column and puts the cursor on it. `lead` says which place it is. */
  const read = (i: number, lead = '') => {
    const at = Math.min(columns.length - 1, Math.max(0, i))
    const column = columns[at]
    if (!column) return
    index.current = at
    const { spoken, shown } = reading(column)
    root.current?.setAttribute('aria-valuenow', String(at))
    root.current?.setAttribute('aria-valuetext', lead + spoken)
    const spans = readout.current?.children
    shown.forEach((text, k) => {
      const span = spans?.[k]
      if (span) span.textContent = k === 0 ? lead + text : text
    })
    if (cursor.current) {
      cursor.current.style.transform = `translateX(${(column.distance / summary.distance) * 100}%)`
    }
    return column
  }

  /** The reading, with the mark on the map. */
  const show = (i: number) => {
    const column = read(i)
    if (!column) return
    cursor.current?.removeAttribute('hidden')
    if (!map) return
    if (!marker.current) {
      const element = document.createElement('div')
      element.className = 'track-mark'
      marker.current = new Marker({ element }).setLngLat([column.lng, column.lat]).addTo(map)
    } else marker.current.setLngLat([column.lng, column.lat])
    const { dataset } = marker.current.getElement()
    dataset.lng = String(column.lng)
    dataset.lat = String(column.lat)
  }

  useEffect(() => {
    // The focus brings the chart into view, and has its reading said.
    go.current = (column) => {
      show(column)
      root.current?.focus()
    }
  })

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const metres = ((event.clientX - box.left) / box.width) * summary.distance
    const after = columns.findIndex((c) => c.to > metres)
    show(after < 0 ? columns.length - 1 : after)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const to: Record<string, number> = {
      ArrowLeft: index.current - 1,
      ArrowDown: index.current - 1,
      ArrowRight: index.current + 1,
      ArrowUp: index.current + 1,
      PageDown: index.current - PAGE,
      PageUp: index.current + PAGE,
      Home: 0,
      End: columns.length - 1,
    }
    const next = to[event.key]
    if (next === undefined) return
    event.preventDefault()
    show(next)
  }

  return (
    <div
      ref={root}
      className="chart"
      role="slider"
      tabIndex={0}
      aria-label="Line profile"
      aria-valuemin={0}
      aria-valuemax={columns.length - 1}
      aria-valuenow={0}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        // A finger that leaves the chart while down goes on reading it.
        event.currentTarget.setPointerCapture(event.pointerId)
        follow(event)
      }}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse' || event.buttons !== 0) follow(event)
      }}
    >
      <p ref={readout} className="profile__readout">
        <span />
        <span />
        <span />
        <span />
      </p>
      <p className="profile__caption">Elevation</p>
      <div className="chart__plot chart__plot--elevation">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <Gap id="profile-gap-elevation" d={drawn.noElevation} />
          <path className="chart__line" d={drawn.line} vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <p className="profile__caption">
        Slope along the line. Height: line gradient.
        {!keyed && ' Colour: estimated terrain slope.'}
      </p>
      <div className="chart__plot chart__plot--slope">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <Gap id="profile-gap-slope" d={drawn.noSlope} />
          <path
            className="chart__threshold"
            d={`M0 ${HEIGHT / 2}H${WIDTH}`}
            vectorEffect="non-scaling-stroke"
          />
          {CLASSES.map((c) => (
            <path key={c} data-band={c} d={drawn.bands[c]} />
          ))}
          {/* The steeper classes over the gentler, so that none of them hides one. */}
          {CLASSES.map((c) => (
            <path key={c} data-slope={c} d={drawn.slopes[c]} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <span className="chart__degrees">30°</span>
      </div>
      <p className="chart__axis">
        <span>0</span>
        <span>{formatDistance(summary.distance)}</span>
      </p>
      <div className="chart__cursor" ref={cursor} hidden aria-hidden="true" />
    </div>
  )
})
