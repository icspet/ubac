import {
  ASPECTS,
  DEFAULT_TERRAIN_FILTER,
  elevationText,
  FILTER_MIN_ZOOM,
  type FilterLimit,
  type FilterView,
  filterStatus,
  slopeText,
  stepFilter,
  type TerrainFilter,
  toggleSector,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { FILTER_NOTE, LINE_WARNING } from './filterNote'
import { Info } from './Info'
import { Segmented } from './Segmented'
import { useViewSource } from './useViewSource'
import './TerrainFilter.css'

export const FILTER_BUTTON_ID = 'filter-terrain'
const PANEL_ID = 'filter-panel'

/** The filter and whether its panel is open. Off (null) until the panel is first opened. */
export function useTerrainFilter() {
  const [filter, setFilter] = useState<TerrainFilter | null>(null)
  const [open, setOpen] = useState(false)
  // Focused after the render: under an open sheet the button is hidden and cannot take focus.
  const toButton = useRef(false)
  useEffect(() => {
    if (!toButton.current) return
    toButton.current = false
    document.getElementById(FILTER_BUTTON_ID)?.focus()
  })
  return {
    filter,
    open: open && filter !== null,
    setFilter,
    show: () => {
      setFilter((f) => f ?? DEFAULT_TERRAIN_FILTER)
      setOpen(true)
    },
    fold: () => {
      setOpen(false)
      toButton.current = true
    },
    clear: () => {
      setFilter(null)
      setOpen(false)
      toButton.current = true
    },
  }
}

type Filter = ReturnType<typeof useTerrainFilter>

export function FilterButton({ state }: { state: Filter }) {
  return (
    <button
      type="button"
      id={FILTER_BUTTON_ID}
      className="filter-open surface"
      aria-expanded={state.open}
      aria-controls={state.open ? PANEL_ID : undefined}
      onClick={state.open ? state.fold : state.show}
    >
      Filter<span className="filter-open__word"> terrain</span>
    </button>
  )
}

/** Whether the map is too far out for the filter to be painted. */
function useZoomedOut(map: MapLibreMap | null) {
  const [out, setOut] = useState(false)
  useEffect(() => {
    if (!map) return
    const read = () => setOut(map.getZoom() < FILTER_MIN_ZOOM)
    read()
    map.on('zoom', read)
    return () => {
      map.off('zoom', read)
    }
  }, [map])
  return out
}

/** Eight sectors, north up. Each one is a button that keeps or drops its aspect. */
function Rose({ filter, onChange }: { filter: TerrainFilter; onChange: Filter['setFilter'] }) {
  const at = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180
    return `${(108 + r * Math.sin(a)).toFixed(1)} ${(108 - r * Math.cos(a)).toFixed(1)}`
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: an SVG has no fieldset.
    <svg className="filter-rose" viewBox="0 0 216 216" role="group" aria-label="Aspects">
      {ASPECTS.map((aspect, i) => {
        const [from, to] = [i * 45 - 21.6, i * 45 + 21.6]
        const [x, y] = at(71, i * 45).split(' ')
        const toggle = () => onChange(toggleSector(filter, aspect))
        return (
          // biome-ignore lint/a11y/useSemanticElements: a wedge cannot be an HTML button.
          <g
            key={aspect}
            role="button"
            tabIndex={0}
            aria-label={aspect}
            aria-pressed={filter.sectors.includes(aspect)}
            onClick={toggle}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              // Or the point readout would take Enter for the map.
              e.stopPropagation()
              toggle()
            }}
          >
            <path
              d={`M${at(36, from)} L${at(106, from)} A106 106 0 0 1 ${at(106, to)} L${at(36, to)} A36 36 0 0 0 ${at(36, from)}Z`}
            />
            <text x={x} y={y}>
              {aspect}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

interface StepProps {
  filter: TerrainFilter
  limit: FilterLimit
  /** "slope from": names the two buttons. */
  name: string
  value: string
  onChange: Filter['setFilter']
}

/** One limit, moved a step at a time: nothing to drag. */
function Step({ filter, limit, name, value, onChange }: StepProps) {
  const button = (by: 1 | -1) => {
    const next = stepFilter(filter, limit, by)
    return (
      <button
        type="button"
        aria-label={`${by === 1 ? 'Raise' : 'Lower'} ${name}`}
        // Not `disabled`, which would drop the focus at the end of the range.
        aria-disabled={next === null}
        onClick={() => next && onChange(next)}
      >
        {by === 1 ? '+' : '−'}
      </button>
    )
  }
  return (
    <div className="filter-step">
      {button(-1)}
      <output aria-label={name}>
        <small aria-hidden="true">{limit.endsWith('Min') ? 'From' : 'To'}</small>
        {value}
      </output>
      {button(1)}
    </div>
  )
}

const TABS = ['aspect', 'slope', 'elevation'] as const

interface Props {
  state: Filter
  map: MapLibreMap | null
  /** From the painted layer. Empty: the view is not counted, and nothing is said of it. */
  view: FilterView
  /** A line is on the map. */
  line: boolean
}

/** The map's credit goes under the folded filter by its height (TerrainFilter.css). */
function publishHeight(element: HTMLElement | null) {
  if (!element) return
  const { style } = document.documentElement
  const publish = () => style.setProperty('--filter-height', `${element.offsetHeight}px`)
  publish()
  const observer = new ResizeObserver(publish)
  observer.observe(element)
  return () => {
    observer.disconnect()
    style.removeProperty('--filter-height')
  }
}

/** The open panel, or what is left of it folded: always with the note and the bulletins. */
export function TerrainFilterPanel({ state, map, view, line }: Props) {
  const { filter, open, setFilter } = state
  const zoomedOut = useZoomedOut(map)
  // Only the open panel names it: with no filter, nothing is read.
  const { source } = useViewSource(open ? map : null, { credit: false })
  const [tab, setTab] = useState<(typeof TABS)[number]>('aspect')
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true })
  }, [open])

  if (!filter) return null

  const aspects = filter.sectors.join(', ') || 'All aspects'
  const slope = slopeText(filter)
  const elevation = elevationText(filter)
  const status = (
    <div className="filter-status" role="status">
      {filterStatus(view, zoomedOut).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
  const notes = (
    <>
      <p className="filter-note">{FILTER_NOTE}</p>
      {/* The line's panel, which says it, is put away under this one (TerrainFilter.css). */}
      {line && <p className="filter-line-warning">{LINE_WARNING}</p>}
      <a className="filter-link" href={BULLETINS_URL} target="_blank" rel="noopener">
        <span className="filter-link__long">Avalanche bulletins</span>
        <span className="filter-link__short" aria-hidden="true">
          Bulletins
        </span>
      </a>
    </>
  )

  if (!open) {
    return (
      <section
        ref={publishHeight}
        className="filter filter--folded surface"
        aria-label="Terrain filter"
      >
        <div className="filter-chip">
          <button
            type="button"
            className="filter-chip__what"
            aria-label={`Edit filter: ${aspects}, ${slope}, ${elevation}`}
            onClick={state.show}
          >
            <span>
              {aspects}, {slope}
              <br />
              {elevation}
            </span>
          </button>
          <button
            type="button"
            className="filter-chip__clear"
            aria-label="Clear filter"
            onClick={state.clear}
          >
            ×
          </button>
        </div>
        {notes}
        {status}
      </section>
    )
  }

  const value = (limit: FilterLimit, unit: string, none: string) =>
    filter[limit] === undefined ? none : `${filter[limit]}${unit}`
  const step = (limit: FilterLimit, name: string, text: string) => (
    <Step filter={filter} limit={limit} name={name} value={text} onChange={setFilter} />
  )

  return (
    <section
      id={PANEL_ID}
      ref={panel}
      tabIndex={-1}
      className="filter filter--open surface"
      aria-label="Filter terrain"
      data-tab={tab}
      onKeyDown={(e) => {
        // Open details take Escape for themselves.
        if (
          e.key !== 'Escape' ||
          panel.current?.querySelector('.info__button[aria-expanded="true"]')
        )
          return
        e.stopPropagation()
        state.fold()
      }}
    >
      <div className="filter-head">
        <h2>Filter terrain</h2>
        <Info label="Filter details">
          {source?.status === 'known' && (
            <p className="legend__note">
              Slope from {source.name},{' '}
              <span className="legend__figure">{source.resolution} m</span>
            </p>
          )}
          {source?.status === 'unknown' && <p className="legend__note">Source unknown</p>}
          <p className="legend__note">Elevation data: Mapterhorn.</p>
          <p className="legend__note">Short steep faces can read flatter than they are.</p>
        </Info>
        <button
          type="button"
          className="filter-text"
          aria-label="Clear filter"
          onClick={state.clear}
        >
          Clear
        </button>
        <button
          type="button"
          className="filter-text"
          aria-label="Close filter panel"
          onClick={state.fold}
        >
          Close
        </button>
      </div>
      <Segmented
        legend="Condition"
        name="filter-tab"
        className="segmented filter-tabs"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'aspect', label: <Tab name="Aspect" value={filter.sectors.join(', ') || 'All'} /> },
          {
            id: 'slope',
            label: <Tab name="Slope" value={slope === 'any slope' ? 'Any' : slope} />,
          },
          {
            id: 'elevation',
            label: (
              <Tab name="Elevation" value={elevation === 'any elevation' ? 'Any' : elevation} />
            ),
          },
        ]}
      />
      <div className="filter-body">
        <fieldset data-part="aspect">
          <legend>
            Aspect <b>{aspects}</b>
          </legend>
          <Rose filter={filter} onChange={setFilter} />
        </fieldset>
        <fieldset data-part="slope">
          <legend>
            Slope <b>{slope}</b>
          </legend>
          <div className="filter-row">
            {step('slopeMin', 'slope from', value('slopeMin', '°', 'Any'))}
            {step('slopeMax', 'slope to', value('slopeMax', '°', 'No limit'))}
          </div>
        </fieldset>
        <fieldset data-part="elevation">
          <legend>
            Elevation <b>{elevation}</b>
          </legend>
          <div className="filter-row">
            {step('elevationMin', 'elevation from', value('elevationMin', ' m', 'Any'))}
            {step('elevationMax', 'elevation to', value('elevationMax', ' m', 'Any'))}
          </div>
        </fieldset>
      </div>
      {status}
      <p className="filter-note">Slope is not avalanche danger.</p>
      {notes}
    </section>
  )
}

/** A tab of the phone panel, with what it holds, so nothing set is out of sight. */
function Tab({ name, value }: { name: string; value: string }) {
  return (
    <>
      {name}
      <b>{value}</b>
    </>
  )
}
