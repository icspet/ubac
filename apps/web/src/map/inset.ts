import type { Inset } from '@ubac/map-engine/track'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { motionQuery, PHONE_UPRIGHT, ROOMY } from '../media'
import { sheetCovers } from '../ui/publishHeight'

/** Room between what is framed and the controls, for the relief and the marks on it. */
const GAP = 32
/** The least map beside the legend, or above it, or under a panel, that a line is framed in. */
const BESIDE = 100

/**
 * What the controls and an open panel cover, measured, so the camera can keep what it shows clear
 * of them. The panel is one on the right of a low screen: the others have theirs in the sheet.
 */
export function measureInset(panel: DOMRect | undefined, width: number, height: number): Inset {
  const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
  const row = rect('.chrome--top')?.bottom ?? 0
  const legend = rect('.legend')
  if (window.matchMedia(PHONE_UPRIGHT).matches) {
    const top = row + GAP
    return {
      top,
      // The sheet at its low height, wherever it is now: the camera does not go by its height. Where
      // that leaves next to no map, a line would be seen from far away: it then reaches under it.
      bottom: Math.min(sheetCovers() + GAP, height - top - BESIDE),
      left: GAP,
      right: GAP,
    }
  }
  if (window.matchMedia(ROOMY).matches) {
    return {
      top: row + GAP,
      bottom: height - (rect('.sheet-tabs')?.top ?? height) + GAP,
      left: (rect('.view-sheet:not([hidden])')?.right ?? 0) + GAP,
      right: GAP,
    }
  }
  const side = panel?.left ?? width
  // With hardly any map between the legend and the panel, what is framed goes above the legend.
  const above =
    legend !== undefined && side - legend.right < BESIDE && legend.top - row > 2 * GAP + BESIDE
  return {
    top: row + GAP,
    bottom: (above ? height - legend.top : 0) + GAP,
    left: (above ? 0 : (legend?.right ?? 0)) + GAP,
    right: width - side + GAP,
  }
}

/**
 * How far from the middle of the screen the camera has to aim so that a mark, which may land
 * `reach` pixels from there, stays clear of what is covered. No more than it takes; with too
 * little room, the middle of what is left.
 */
export function clearOffset(
  { top, bottom, left, right }: Inset,
  width: number,
  height: number,
  reach: number,
): [number, number] {
  const along = (low: number, high: number, middle: number) =>
    low + reach > high - reach
      ? (low + high) / 2 - middle
      : Math.min(Math.max(middle, low + reach), high - reach) - middle
  return [along(left, width - right, width / 2), along(top, height - bottom, height / 2)]
}

/**
 * An open panel or a legend would cover a mark in the middle of the screen: the camera then aims
 * beside it. `reach` is the room the mark needs on each side, `room` what it needs on one side
 * only.
 */
export function clearOfPanels(
  map: MapLibreMap,
  reach: number,
  room: Partial<Inset> = {},
): [number, number] {
  const { width, height } = map.getContainer().getBoundingClientRect()
  const panel = document.querySelector('.filter--open') ?? document.querySelector('.track-panel')
  const inset = measureInset(panel?.getBoundingClientRect(), width, height)
  for (const side of ['top', 'bottom', 'left', 'right'] as const) inset[side] += room[side] ?? 0
  return clearOffset(inset, width, height, reach)
}

/** Room around a mark that is brought into sight, and how long the map takes to do it. */
const MARK_ROOM = 24
export const SHOW_MS = 300

const footOf = (selector: string) =>
  document.querySelector(selector)?.getBoundingClientRect().bottom ?? 0

const pan = (map: MapLibreMap, by: [number, number]) =>
  map.panBy(by, { duration: motionQuery().matches ? 0 : SHOW_MS })

/**
 * Moves the map down for a card of a point that fits neither over it nor between it and the sheet,
 * as far as leaves the card under the top row.
 */
export function makeRoomOver(
  map: MapLibreMap,
  at: { lng: number; lat: number },
  { above, below }: { above: number; below: number },
) {
  const { y } = map.project([at.lng, at.lat])
  const floor = map.getContainer().clientHeight - sheetCovers()
  const to = above + footOf('.chrome--top')
  if (y < above && y + below > floor && to < floor) pan(map, [0, y - to])
}

/**
 * Moves the map just enough for a point to be seen over a card of `sheet` pixels docked at the
 * bottom: under the compass where there is room for that, and under the top row otherwise.
 */
export function showOverSheet(map: MapLibreMap, at: { lng: number; lat: number }, sheet: number) {
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  const bottom = height - sheet - MARK_ROOM
  const under = (selector: string) => footOf(selector) + MARK_ROOM
  const top = under('.compass') <= bottom ? under('.compass') : under('.chrome--top')
  const p = map.project([at.lng, at.lat])
  const x = Math.min(Math.max(p.x, MARK_ROOM), width - MARK_ROOM)
  const y = Math.min(Math.max(p.y, top), bottom)
  if (Math.hypot(p.x - x, p.y - y) < 1) return
  pan(map, [p.x - x, p.y - y])
}
