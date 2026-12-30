import { AttributionControl, type Map as MapLibreMap } from 'maplibre-gl'
import { canHover, isHovered } from './hover'

const controls = new WeakMap<MapLibreMap, AttributionControl>()

/** Maps whose credit has been seen for long enough, or that have been used: only then it folds. */
const seen = new WeakSet<MapLibreMap>()

/**
 * How long the credit stays in full after the map loads, before it folds behind its "i" button.
 * OpenStreetMap's guidelines ask for the credit to be seen without interaction, and allow it to
 * fold after five seconds or when the map is used, as long as a button still leads to it:
 * https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
 */
const CREDIT_SHOWN_MS = 5000

/** What each part of the app has added to a map's attribution, by the name it uses. */
const credits = new WeakMap<MapLibreMap, Map<string, string>>()

/**
 * Sets the map's attribution: what its sources declare, plus what each `name` has set here (HTML,
 * escaped by the caller), so one credit never takes the place of another. No `credit` takes the
 * name's own away. The control is replaced, not edited, because MapLibre reads custom attribution
 * only when the control is made.
 *
 * The text shows in full at first, then folds behind the "i"; hovering, tapping or Enter on the
 * "i" shows it again. A new source in view does not unfold it.
 */
export function setCredit(map: MapLibreMap, name: string, credit?: string): void {
  const held = credits.get(map) ?? new Map<string, string>()
  if (credit) held.set(name, credit)
  else held.delete(name)
  credits.set(map, held)

  const previous = controls.get(map)
  const open = previous ? isOpen(creditElement(map)) : true
  if (previous) map.removeControl(previous)
  const control = new AttributionControl({
    compact: true,
    ...(held.size ? { customAttribution: [...held.values()] } : {}),
  })
  map.addControl(control)
  controls.set(map, control)

  const element = creditElement(map)
  if (!element) return
  // With the compact class already set, MapLibre does not open the control by itself.
  element.classList.add('maplibregl-compact')
  setOpen(element, open)
  // A control made anew with its text open is the same credit to the reader: no fade again.
  const text = element.querySelector('.maplibregl-ctrl-attrib-inner')
  for (const fade of text?.getAnimations() ?? []) fade.finish()
  openOnHover(map, element)
  if (!previous) foldWhenSeen(map)
}

/**
 * The credit of the elevation source in view. Call without `credit` for the generic attribution.
 */
export const setViewCredit = (map: MapLibreMap, credit?: string): void =>
  setCredit(map, 'view', credit)

function creditElement(map: MapLibreMap): HTMLElement | null {
  return map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib')
}

function isOpen(element: HTMLElement | null): boolean {
  return element?.classList.contains('maplibregl-compact-show') ?? false
}

function setOpen(element: HTMLElement, open: boolean) {
  element.classList.toggle('maplibregl-compact-show', open)
  element.toggleAttribute('open', open)
}

/** MapLibre only toggles on click. A finger has no hover, so touch keeps that behaviour. */
function openOnHover(map: MapLibreMap, element: HTMLElement) {
  element.addEventListener('pointerenter', (event) => {
    if (canHover(event)) setOpen(element, true)
  })
  element.addEventListener('pointerleave', (event) => {
    if (canHover(event) && seen.has(map)) setOpen(element, false)
  })
  element.addEventListener('focusout', (event) => {
    const inside = event.relatedTarget instanceof Node && element.contains(event.relatedTarget)
    // Not while hovered: a click on the text takes the focus away from the "i".
    if (!inside && seen.has(map) && !isHovered(element)) setOpen(element, false)
  })
  // The hover has already opened it: a click on the "i" out of habit must not close it.
  element.addEventListener(
    'click',
    (event) => {
      const onButton = (event.target as Element).closest('.maplibregl-ctrl-attrib-button')
      if (!onButton || !canHover(event) || !isOpen(element)) return
      event.preventDefault()
      event.stopPropagation()
    },
    { capture: true },
  )
}

/** Folds the credit once it has been on screen long enough, and whenever the map is used. */
function foldWhenSeen(map: MapLibreMap) {
  const fold = () => {
    seen.add(map)
    const element = creditElement(map)
    if (element) setOpen(element, false)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  map.once('load', () => {
    timer = setTimeout(() => {
      // Someone is reading it or on one of its links: leaving it or using the map folds it.
      const element = creditElement(map)
      if (element && (isHovered(element) || element.matches(':focus-within'))) seen.add(map)
      else fold()
    }, CREDIT_SHOWN_MS)
  })
  map.on('click', fold)
  // The app's own camera moves have no original event.
  map.on('movestart', (event) => {
    if (event.originalEvent) fold()
  })
  map.once('remove', () => clearTimeout(timer))
}
