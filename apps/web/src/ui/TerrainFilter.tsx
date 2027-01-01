import {
  ASPECTS,
  DEFAULT_TERRAIN_FILTER,
  elevationText,
  type FilterLimit,
  type FilterView,
  filterMinZoom,
  filterStatus,
  glacierLayerIds,
  isFlatOnly,
  isFlatPreset,
  type LinkedPoint,
  slopeText,
  stepFilter,
  type TerrainFilter,
  toggleFlat,
  toggleSector,
  type UnknownState,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PHONE_UPRIGHT } from '../media'
import { BULLETINS_URL } from './avalancheCopy'
import { CopyLink } from './CopyLink'
import {
  FILTER_NOTE,
  FLAT_WARNING,
  GLACIER_UNMARKED_NOTE,
  LAKES_NOTE,
  LINE_WARNING,
  SLOPE_NOTE,
  STEEP_FACES_NOTE,
} from './filterNote'
import { GlacierNote } from './GlacierNote'
import { Icon } from './Icon'
import { Info } from './Info'
import { publishHeight } from './publishHeight'
import { Segmented } from './Segmented'
import { UnknownKey, UnknownSwatch } from './UnknownKey'
import { unstopped } from './unstopped'
import { useInView } from './useInView'
import { useMedia } from './useMedia'
import { useMoreBelow } from './useMoreBelow'
import { useViewSource } from './useViewSource'
import { ViewSheet } from './ViewSheet'
import { loadFilter, saveFilter } from './viewState'

const EDIT_ID = 'filter-edit'
const PANEL_ID = 'filter-panel'

/**
 * What is set, kept on the device, and whether the panel is open.
 * `putAside`: there is no room for the filter; it comes back folded.
 */
export function useTerrainFilter(putAside: boolean) {
  const [filter, setFilter] = useState<TerrainFilter>(() => loadFilter())
  // The untouched default is not written: nothing is kept of a filter never set.
  useEffect(() => {
    if (filter !== DEFAULT_TERRAIN_FILTER) saveFilter(filter)
  }, [filter])
  const [open, setOpen] = useState(false)
  const putAway = useCallback(() => setOpen(false), [])
  if (putAside && open) setOpen(false)
  // Focused after the render, which is when the folded filter is there.
  const toFolded = useRef(false)
  useEffect(() => {
    if (!toFolded.current) return
    toFolded.current = false
    document.getElementById(EDIT_ID)?.focus()
  })
  return {
    filter,
    open,
    setFilter,
    setOpen,
    show: () => setOpen(true),
    /** Folds it without moving the focus. */
    putAway,
    fold: () => {
      setOpen(false)
      toFolded.current = true
    },
  }
}

type Filter = ReturnType<typeof useTerrainFilter>

/** Whether the map is too far out for the filter to be painted. */
function useZoomedOut(map: MapLibreMap | null, filter: TerrainFilter) {
  const min = filterMinZoom(filter)
  const [out, setOut] = useState(false)
  useEffect(() => {
    if (!map) return
    const read = () => setOut(map.getZoom() < min)
    read()
    map.on('zoom', read)
    return () => {
      map.off('zoom', read)
    }
  }, [map, min])
  return out
}

/**
 * The flat ground warning, in a status region that is on the page before it: a screen reader is told
 * when it appears. `room` keeps its lines while it is not said, so that nothing moves.
 */
function FlatWarning({ on, room }: { on: boolean; room?: boolean }) {
  return (
    <div className="filter-flat-slot" role="status" data-room={room ? FLAT_WARNING : undefined}>
      {on && <p className="filter-flat-warning">{FLAT_WARNING}</p>}
    </div>
  )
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
        <Icon name={by === 1 ? 'plus' : 'minus'} />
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
  /** The point a link copied now carries. */
  point: () => LinkedPoint | null
  /** A line is on the map. */
  line: boolean
  unknown: UnknownState
}

/** The map's credit goes under the folded filter by its height (TerrainFilter.css). */
const filterHeight = publishHeight('--filter-height')

/**
 * The open panel, or what is left of it folded: always with the note and the bulletins. On a phone
 * held upright both are the sheet of every view (spec 022).
 */
export function TerrainFilterPanel({ state, map, view, point, line, unknown }: Props) {
  const { filter, open, setFilter } = state
  const upright = useMedia(PHONE_UPRIGHT)
  const zoomedOut = useZoomedOut(map, filter)
  // Only the open panel names it: with no filter, nothing is read.
  const { source } = useViewSource(open ? map : null, { credit: false })
  const [tab, setTab] = useState<(typeof TABS)[number]>('aspect')
  const panel = useRef<HTMLElement>(null)
  // False for one render, so that a warning a link brings is put in a region already there.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  useEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true })
  }, [open])

  const aspects = filter.sectors.join(', ') || 'All aspects'
  const slope = slopeText(filter)
  const elevation = elevationText(filter)
  const flatOnly = isFlatOnly(filter)
  const warns = ready && flatOnly
  const flat = isFlatPreset(filter)
  const status = (
    <div className="filter-status" role="status">
      {filterStatus(view, zoomedOut, filter, unknown.gaps).map((line) => (
        <p key={line} {...unstopped(line)}>
          {line}
        </p>
      ))}
    </div>
  )
  // The grey's key ends the note, on its last line: the panel has no line to spare.
  const note = (
    <p className="filter-note">
      {FILTER_NOTE}
      {upright && ` ${SLOPE_NOTE}`}
      <span className="filter-key">
        <UnknownSwatch />
        No data
      </span>
    </p>
  )
  // The line's panel, which says it, is put away under this one (TerrainFilter.css).
  const lineWarning = line && <p className="filter-line-warning">{LINE_WARNING}</p>
  const glacier = useInView(map, glacierLayerIds)
  // A short screen bounds the warning, which then scrolls.
  const warning = useMoreBelow()
  // The filter marks glacier ground and draws no hatch there.
  const glacierNote = glacier && (
    <p
      ref={warning.ref}
      className="filter-glacier"
      {...(warning.scrolls && { tabIndex: 0, role: 'group', 'aria-label': 'Crevasse warning' })}
    >
      {GLACIER_UNMARKED_NOTE}
    </p>
  )
  const bulletins = (
    <a className="filter-link" href={BULLETINS_URL} target="_blank" rel="noopener">
      <span className="filter-link__long">Avalanche bulletins</span>
      <span className="filter-link__short" aria-hidden="true">
        Bulletins
      </span>
    </a>
  )

  const value = (limit: FilterLimit, unit: string, none: string) =>
    filter[limit] === undefined ? none : `${filter[limit]}${unit}`
  const step = (limit: FilterLimit, name: string, text: string) => (
    <Step filter={filter} limit={limit} name={name} value={text} onChange={setFilter} />
  )
  const controls = (
    <>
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
      <div className="filter-body panel-scroll">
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
          <button
            type="button"
            className="filter-text filter-flat"
            aria-pressed={flat}
            onClick={() => setFilter(toggleFlat(filter))}
          >
            <Icon name="flat" filled={flat} />
            Flat
          </button>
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
    </>
  )
  const details = (
    <>
      {source?.status === 'known' && (
        <p className="legend__note">
          Slope from {source.name}, <span className="legend__figure">{source.resolution} m</span>
        </p>
      )}
      {source?.status === 'unknown' && <p className="legend__note">Source unknown</p>}
      <p className="legend__note">Elevation data: Mapterhorn.</p>
      <p className="legend__note">{STEEP_FACES_NOTE}</p>
      {/* In the sheet it is beside the note, always. */}
      {!upright && (
        <ul className="legend__list">
          <UnknownKey>No data</UnknownKey>
        </ul>
      )}
      {flatOnly && <p className="legend__note">{LAKES_NOTE}</p>}
    </>
  )

  if (upright) {
    const said = (
      <>
        {status}
        {note}
        <FlatWarning on={warns} />
        <GlacierNote map={map} view="filter" />
      </>
    )
    return (
      <ViewSheet
        map={map}
        view="filter"
        label="Terrain filter"
        title="Filter"
        raised={open}
        onRaise={state.setOpen}
        aside={
          <p className="filter-set">
            {aspects}, {slope}
            <br />
            {elevation}
          </p>
        }
        date={`${aspects}, ${slope}, ${elevation}`}
        said={said}
        controls={
          <div className="filter filter--sheet" data-tab={tab}>
            {controls}
          </div>
        }
        peek={said}
      >
        <div className="filter-foot">
          {bulletins}
          <CopyLink filter={filter} point={point} />
        </div>
        {details}
      </ViewSheet>
    )
  }

  if (!open) {
    return (
      <section
        ref={filterHeight}
        className="filter filter--folded surface"
        aria-label="Terrain filter"
      >
        <button
          type="button"
          id={EDIT_ID}
          className="filter-chip"
          aria-label={`Edit filter: ${aspects}, ${slope}, ${elevation}`}
          onClick={state.show}
        >
          <span>
            {aspects}, {slope}
            <br />
            {elevation}
          </span>
        </button>
        {note}
        <FlatWarning on={warns} />
        {lineWarning}
        {bulletins}
        {status}
        {glacierNote}
      </section>
    )
  }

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
        <Info label="Filter details">{details}</Info>
        <button
          type="button"
          className="filter-text"
          aria-label="Close filter panel"
          onClick={state.fold}
        >
          <Icon name="close" />
          Close
        </button>
      </div>
      {controls}
      <div className="filter-said">
        {glacierNote}
        {status}
        <p className="filter-note">{SLOPE_NOTE}</p>
        {note}
        {lineWarning}
        {/* Its room is kept, so that it moves no button. */}
        <FlatWarning on={warns} room />
        <div className="filter-foot">
          {bulletins}
          <CopyLink filter={filter} point={point} />
        </div>
      </div>
    </section>
  )
}

/** A tab of a small screen, with what it holds, so nothing set is out of sight. */
function Tab({ name, value }: { name: string; value: string }) {
  return (
    <>
      {name}
      <b>{value}</b>
    </>
  )
}
