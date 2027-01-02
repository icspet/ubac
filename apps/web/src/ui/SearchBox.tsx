import {
  NOMINATIM_MIN_INTERVAL_MS,
  photonUrl,
  type SearchResult,
  SearchUnavailableError,
  type SearchView,
  searchNominatim,
  searchPhoton,
  views,
} from '@ubac/map-engine'
import type { Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { addSearchMarker, goToResult, targetOf } from '../map/searchTarget'
import { PHONE_UPRIGHT, ROOMY } from '../media'
import { highlightParts } from './highlight'
import { Icon } from './Icon'
import { NOT_KEPT, savedAt } from './places'
import { SheetHandle } from './SheetHandle'
import { useMedia } from './useMedia'
import type { Places } from './usePlaces'

const MIN_CHARS = 2
const DEBOUNCE_MS = 250
/** After Photon fails, wait this long before asking it again (unless it said how long). */
const COOLDOWN_MS = 10_000

interface Props {
  map: MapLibreMap | null
  /** Where a result can be saved. */
  places: Places | null
}

type Shown =
  | { kind: 'results'; results: SearchResult[]; source: 'Photon' | 'Nominatim'; forQuery: string }
  | { kind: 'empty'; source: 'Photon' | 'Nominatim'; forQuery: string }
  | { kind: 'unavailable'; forQuery: string }

const MESSAGES = {
  empty: 'No places found',
  unavailable: 'Search is unavailable right now',
} as const

const clean = (text: string) => text.trim().replace(/\s+/g, ' ')
/** There the open search is a sheet at its full height (spec 022). */
const isSheet = () => window.matchMedia(PHONE_UPRIGHT).matches
/** There it is a round button in the bar at the foot, and opens in its place. */
const isBar = () => window.matchMedia(ROOMY).matches

const aboutOf = ({ type, context, country }: SearchResult) =>
  [type, context, country].filter(Boolean).join(', ')

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return Boolean(
    el?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'),
  )
}

function currentView(map: MapLibreMap | null): SearchView {
  if (!map)
    return { lng: views.europe.center[0], lat: views.europe.center[1], zoom: views.europe.zoom }
  const c = map.getCenter()
  return { lng: c.lng, lat: c.lat, zoom: map.getZoom() }
}

function announcement(shown: Shown | null): string {
  if (!shown) return ''
  if (shown.kind === 'results') {
    const n = shown.results.length
    return `${n} ${n === 1 ? 'result' : 'results'}`
  }
  return MESSAGES[shown.kind]
}

export function SearchBox({ map, places }: Props) {
  const id = useId()
  const listId = `${id}-list`
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState<Shown | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [unsaved, setUnsaved] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const sheet = useMedia(PHONE_UPRIGHT) && expanded && places !== null

  const fold = useCallback(() => {
    flushSync(() => {
      setOpen(false)
      setExpanded(false)
      setUnsaved(false)
    })
    opener.current?.focus()
  }, [])

  const photonCache = useRef(new Map<string, SearchResult[]>())
  const nominatimCache = useRef(new Map<string, SearchResult[]>())
  const blockedUntil = useRef(0)
  const lastNominatim = useRef(0)
  const fallback = useRef<AbortController | null>(null)
  /** The text the field holds because a result was picked: it is not searched again. */
  const picked = useRef<string | null>(null)
  const marker = useRef<Marker | null>(null)
  const mapRef = useRef(map)
  mapRef.current = map

  const clearMarker = useCallback(() => {
    marker.current?.remove()
    marker.current = null
  }, [])
  useEffect(() => clearMarker, [clearMarker])

  // Photon, while typing: 2 characters, 250 ms after the last key, the older request aborted.
  useEffect(() => {
    const text = clean(query)
    fallback.current?.abort()
    if (picked.current === query) return
    picked.current = null
    if (text.length < MIN_CHARS) {
      setShown(null)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const view = currentView(mapRef.current)
      const key = photonUrl(text.toLowerCase(), view)
      const cached = photonCache.current.get(key)
      const settle = (results: SearchResult[]) => {
        setShown(
          results.length > 0
            ? { kind: 'results', results, source: 'Photon', forQuery: text }
            : { kind: 'empty', source: 'Photon', forQuery: text },
        )
        setActive(0)
        setOpen(true)
      }
      if (cached) return settle(cached)
      if (Date.now() < blockedUntil.current) {
        setShown({ kind: 'unavailable', forQuery: text })
        setOpen(true)
        return
      }
      try {
        const results = await searchPhoton(text, view, controller.signal)
        photonCache.current.set(key, results)
        settle(results)
      } catch (err) {
        if (controller.signal.aborted) return
        if (!(err instanceof SearchUnavailableError)) throw err
        console.warn(err.message)
        blockedUntil.current = Date.now() + (err.retryAfter ?? COOLDOWN_MS / 1000) * 1000
        setShown({ kind: 'unavailable', forQuery: text })
        setActive(0)
        setOpen(true)
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const pick = useCallback(
    (result: SearchResult) => {
      const target = mapRef.current
      picked.current = result.name
      setQuery(result.name)
      setShown(null)
      setOpen(false)
      // The map it flies over is under the sheet.
      if (isSheet()) fold()
      if (!target) return
      clearMarker()
      goToResult(target, result)
      marker.current = addSearchMarker(target, result.point)
    },
    [clearMarker, fold],
  )

  // Nominatim: one request, only on Enter, after Photon failed (its policy forbids autocomplete).
  const askFallback = useCallback(async () => {
    const text = clean(query)
    if (shown?.kind !== 'unavailable' || shown.forQuery !== text) return
    const cached = nominatimCache.current.get(text.toLowerCase())
    const settle = (results: SearchResult[]) => {
      setShown(
        results.length > 0
          ? { kind: 'results', results, source: 'Nominatim', forQuery: text }
          : { kind: 'empty', source: 'Nominatim', forQuery: text },
      )
      setActive(0)
      setOpen(true)
    }
    if (cached) return settle(cached)
    if (Date.now() - lastNominatim.current < NOMINATIM_MIN_INTERVAL_MS) return
    lastNominatim.current = Date.now()
    fallback.current?.abort()
    const controller = new AbortController()
    fallback.current = controller
    try {
      const results = await searchNominatim(text, controller.signal)
      nominatimCache.current.set(text.toLowerCase(), results)
      settle(results)
    } catch (err) {
      if (controller.signal.aborted) return
      if (!(err instanceof SearchUnavailableError)) throw err
      console.warn(err.message)
      setShown({ kind: 'unavailable', forQuery: text })
      setOpen(true)
    }
  }, [query, shown])

  const focusInput = useCallback(() => {
    // The field shows and takes the focus at once. A frame later, the button, now hidden, could have
    // lost the focus to nothing, which closes the field.
    flushSync(() => setExpanded(true))
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if (isEditable(event.target)) return
      event.preventDefault()
      focusInput()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [focusInput])

  const clear = () => {
    picked.current = null
    setQuery('')
    setShown(null)
    setOpen(false)
    clearMarker()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const results = shown?.kind === 'results' ? shown.results : []
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!shown) return
        event.preventDefault()
        if (!open) return setOpen(true)
        if (results.length === 0) return
        const step = event.key === 'ArrowDown' ? 1 : -1
        const next = (active + step + results.length) % results.length
        setActive(next)
        // The input keeps the focus, so the browser does not bring the option into view by itself.
        document.getElementById(`${id}-opt-${next}`)?.scrollIntoView({ block: 'nearest' })
        return
      }
      case 'Enter': {
        event.preventDefault()
        const text = clean(query)
        if (open && shown?.kind === 'results' && shown.forQuery === text) {
          const chosen = results[active]
          if (chosen) pick(chosen)
        } else void askFallback()
        return
      }
      case 'Escape':
        event.preventDefault()
        // Only a visible list counts: with nothing shown, the first Escape clears the field.
        if (open && shown !== null) setOpen(false)
        else {
          clear()
          if (isSheet() || isBar()) fold()
          else setExpanded(false)
        }
        return
    }
  }

  // A list that opens again starts at its first option, which is the one in view.
  useEffect(() => {
    if (!open) setActive(0)
  }, [open])

  // Focus leaving the whole search (not moving inside it) closes the list.
  const queryRef = useRef(query)
  queryRef.current = query
  useEffect(() => {
    const el = root.current
    if (!el) return
    const onFocusOut = (event: FocusEvent) => {
      if (el.contains(event.relatedTarget as Node | null)) return
      // The keyboard of the phone put away: the results stay.
      if (isSheet() && !event.relatedTarget) return
      setOpen(false)
      if (queryRef.current !== '' && !isSheet()) return
      // The bar gets smaller only once the press is over, or its tabs would leave from under it.
      if (pressed && isBar()) afterPress = () => setExpanded(false)
      else setExpanded(false)
    }
    let pressed = false
    let afterPress: (() => void) | undefined
    const press = () => {
      pressed = true
    }
    const release = () => {
      pressed = false
      // After the click that follows.
      if (afterPress) setTimeout(afterPress)
      afterPress = undefined
    }
    el.addEventListener('focusout', onFocusOut)
    document.addEventListener('pointerdown', press, { capture: true })
    document.addEventListener('pointerup', release, { capture: true })
    document.addEventListener('pointercancel', release, { capture: true })
    return () => {
      el.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('pointerdown', press, { capture: true })
      document.removeEventListener('pointerup', release, { capture: true })
      document.removeEventListener('pointercancel', release, { capture: true })
    }
  }, [])

  const showPanel = open && shown !== null
  const listed = showPanel && shown.kind === 'results'
  const activeId = listed ? `${id}-opt-${active}` : undefined
  const results = shown?.kind === 'results' ? shown.results : []
  const source = shown && shown.kind !== 'unavailable' ? shown.source : 'Photon'

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a dialog while it is a sheet
    <div
      ref={root}
      className="search"
      data-expanded={expanded}
      data-sheet
      {...(sheet && { role: 'dialog', 'aria-modal': true, 'aria-label': 'Search' })}
      onKeyDown={(event) => {
        // From a star or another of its buttons; the field has its own.
        if (event.key !== 'Escape' || event.target === input.current) return
        event.preventDefault()
        if (isSheet()) return fold()
        input.current?.focus()
        setOpen(false)
      }}
    >
      <button
        ref={opener}
        type="button"
        className="search__open icon-button surface"
        aria-label="Search"
        onClick={focusInput}
      >
        <Icon name="search" />
      </button>
      {sheet && (
        <div className="search__grab">
          <SheetHandle name="search" whole onClose={fold} />
        </div>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a press beside the words stays in it */}
      <div
        className="search__field surface"
        onMouseDown={(event) => {
          if (!(event.target as Element).closest('input, button')) event.preventDefault()
        }}
      >
        <span className="search__icon" aria-hidden="true">
          <Icon name="search" />
        </span>
        <button type="button" className="search__back" aria-label="Close search" onClick={fold}>
          <Icon name="back" />
        </button>
        <input
          ref={input}
          className="search__input"
          type="text"
          role="combobox"
          aria-label="Search places"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          // Of the list: the panel can also hold one line that says there is none.
          aria-expanded={listed}
          aria-controls={listed ? listId : undefined}
          aria-activedescendant={activeId}
          placeholder="Search peaks, resorts, places"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          value={query}
          onChange={(event) => {
            clearMarker()
            setUnsaved(false)
            setQuery(event.target.value)
          }}
          onFocus={() => {
            if (shown) setOpen(true)
          }}
          onKeyDown={onKeyDown}
        />
        {query === '' ? (
          <span className="search__hint" aria-hidden="true">
            /
          </span>
        ) : (
          <button
            type="button"
            className="search__clear"
            aria-label="Clear search"
            onClick={() => {
              clear()
              input.current?.focus()
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <div className="visually-hidden" role="status">
        {announcement(shown)}
      </div>
      {showPanel && (
        <div className="search__panel raised">
          {/* A new list starts at its top. */}
          <div className="search__scroll" key={shown.forQuery}>
            {shown.kind === 'results' ? (
              <div className="search__rows" data-stars={places !== null}>
                <div id={listId} role="listbox" aria-label="Places" className="search__list">
                  {results.map((result, index) => (
                    // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the combobox input keeps focus and owns the keyboard.
                    <div
                      key={result.id}
                      id={`${id}-opt-${index}`}
                      role="option"
                      aria-selected={index === active}
                      className="search__row"
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => active !== index && setActive(index)}
                      onClick={() => pick(result)}
                    >
                      <span className="search__name">
                        {highlightParts(result.name, query).map((part, i) =>
                          part.bold ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: parts never reorder.
                            <b key={i}>{part.text}</b>
                          ) : (
                            // biome-ignore lint/suspicious/noArrayIndexKey: parts never reorder.
                            <span key={i}>{part.text}</span>
                          ),
                        )}
                      </span>
                      <span className="search__meta">{aboutOf(result)}</span>
                    </div>
                  ))}
                </div>
                {places && map && (
                  // Beside the options and not in them: a list of options holds no buttons.
                  // biome-ignore lint/a11y/useSemanticElements: a fieldset is no part of a grid
                  <div className="search__stars" role="group" aria-label="Save places">
                    {results.map((result) => {
                      const { center, zoom, pitch } = targetOf(map, result)
                      const camera = { lng: center[0], lat: center[1], zoom, pitch }
                      const saved = savedAt(places.list, camera)
                      return (
                        <button
                          key={result.id}
                          type="button"
                          className="icon-button"
                          aria-label={`Save ${result.name}`}
                          aria-pressed={saved !== undefined}
                          onClick={() => {
                            const about = aboutOf(result)
                            setUnsaved(
                              !(saved
                                ? places.remove(saved.id)
                                : places.save({ name: result.name, about, camera })),
                            )
                          }}
                        >
                          <Icon name="star" filled={saved !== undefined} />
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : (
              <p className="search__message" aria-hidden="true">
                {MESSAGES[shown.kind]}
              </p>
            )}
          </div>
          {unsaved && (
            <p className="search__message" role="alert">
              {NOT_KEPT}
            </p>
          )}
          <p className="search__credit">Search by {source}, © OpenStreetMap contributors</p>
        </div>
      )}
    </div>
  )
}
