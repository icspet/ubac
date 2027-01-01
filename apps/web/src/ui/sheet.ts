/**
 * The geometry of the sheet at the foot of a phone (spec 022), in pixels. `y` is how far down it
 * is from its full height, so 0 is full and it grows as the sheet goes down.
 */
export const SHEET = {
  /** What stays on screen at the low height: the colours, the date and the warning of the view. */
  low: 204,
  /** On a short screen the low height is no more than this share of it (spec 022, SC-001). */
  lowShare: 0.25,
  /** The middle height is this share of the screen, and never less than `middleMin`. */
  middleShare: 0.52,
  middleMin: 460,
  /** Left over the sheet at the middle height, on a screen too low for `middleMin`: the top row. */
  mapLeft: 56,
  /** Kept free under the words once they have made the middle height taller. */
  spare: 64,
  /** What the buttons at the top of the map and the scale take over the low height. */
  buttons: 164,
  /** Room at its sides and foot under the full height. */
  side: 8,
  radius: 28,
} as const

/** How far ahead a flick is followed to choose where a panel stops, in seconds. */
export const AHEAD = 0.18
/** A press moves this much before it is a drag, so that what is on a panel can still be pressed. */
export const SLOP = 6
/** The speed of the finger is that of its last moments. */
const TRAIL_MS = 80
/** How much of the finger's way the sheet follows past its ends. */
const GIVE = { over: 0.15, under: 0.25 }

/** Where the finger has just been, and when, in milliseconds. */
export type Trail = readonly { y: number; t: number }[]

export const follow = (trail: Trail, y: number, t: number): Trail => [
  ...trail.filter((was) => t - was.t < TRAIL_MS),
  { y, t },
]

/** In px/s when it is let go at `now`, and 0 once it has been still. */
export function speedOf(trail: Trail, now: number): number {
  const [first, last] = [trail[0], trail.at(-1)]
  if (!first || !last || last.t <= first.t || now - last.t > TRAIL_MS) return 0
  return ((last.y - first.y) / (last.t - first.t)) * 1000
}

/** The click that ends a drag is not a press of the button under the finger. */
export function swallowClick(element: HTMLElement) {
  const swallow = (click: Event) => {
    click.preventDefault()
    click.stopPropagation()
  }
  element.addEventListener('click', swallow, { capture: true, once: true })
  window.setTimeout(() => element.removeEventListener('click', swallow, { capture: true }))
}

export type SheetHeight = 'full' | 'middle' | 'low'
/** A low screen has no room for the middle one. */
export type SheetStops = Readonly<{ full: 0; middle?: number; low: number }>

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * `tall`: the height of the whole sheet. `inset`: the room the phone keeps at its foot. `need`: what
 * has to be read at the low height; where that takes more than the height leaves, it grows, so that
 * no warning is cut off (constitution I). `head`: what has to be seen at the middle height, which is
 * not there when the screen is too low for it, and `room` what it gets where there is that much.
 * `bar`: what the tabs cover of its foot. They come out of the room that the low height has to spare.
 */
export function sheetStops(
  tall: number,
  screen: number,
  inset: number,
  need: number,
  head = 0,
  room = head,
  bar = 0,
): SheetStops {
  const rest = Math.min(SHEET.low, screen * SHEET.lowShare)
  const low = Math.max(0, tall - Math.max(rest, need + bar) - inset - SHEET.side)
  const around = inset + SHEET.side + bar
  const middle =
    tall -
    Math.min(
      tall - SHEET.mapLeft,
      Math.max(SHEET.middleMin, screen * SHEET.middleShare, room + around),
    )
  return middle < low && head + around <= tall - middle
    ? { full: 0, middle, low }
    : { full: 0, low }
}

/**
 * The room the middle height gives the head, which was `was`. It stays while the head fits: what a
 * press makes the sheet say then moves no button from under the finger.
 */
export const roomFor = (head: number, was: number) => (head <= was ? was : head + SHEET.spare)

/** The heights a sheet has, from the full one down. */
const heights = (stops: SheetStops) =>
  (['full', 'middle', 'low'] as const).filter((height) => stops[height] !== undefined)

/** Where a sheet let go at `y` stops, with the speed of the finger in px/s. */
export function restingHeight(stops: SheetStops, y: number, speed: number): SheetHeight {
  const ahead = y + speed * AHEAD
  const away = (height: SheetHeight) => Math.abs((stops[height] ?? 0) - ahead)
  return heights(stops).reduce((best, next) => (away(next) < away(best) ? next : best))
}

/** The next height up or down, or the same one at an end. */
export function nextHeight(stops: SheetStops, from: SheetHeight, up: boolean): SheetHeight {
  const all = heights(stops)
  const at = Math.max(0, all.indexOf(from))
  return all[clamp(at + (up ? -1 : 1), 0, all.length - 1)] ?? from
}

/** Where the sheet is with the finger at `y`: past its ends it gives a little and never leaves. */
export function givingWay(stops: SheetStops, y: number): number {
  if (y < 0) return y * GIVE.over
  return y > stops.low ? stops.low + (y - stops.low) * GIVE.under : y
}

/** What of its look goes with its place: 0 at the full height, 1 from the next one down. */
export function openness(stops: SheetStops, y: number): number {
  return clamp(y / (stops.middle ?? stops.low), 0, 1)
}

/** 0 while the whole text shows, 1 at the low height, where only its first part does. */
export function folding(stops: SheetStops, y: number): number {
  const from = stops.middle ?? 0
  return stops.low > from ? clamp((y - from) / (stops.low - from), 0, 1) : 0
}
