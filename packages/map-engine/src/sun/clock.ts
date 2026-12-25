/**
 * Days and hours of the places on the map. All of them keep Central European time, which is the
 * one shown, whatever the clock of the device says (spec 016).
 */

/** Any place of the zone gives the same time. */
const ZONE = 'Europe/Paris'
const MINUTE_MS = 60_000
export const DAY_MINUTES = 24 * 60

export interface PlaceTime {
  /** As `2026-12-25`. */
  day: string
  /** Since midnight, on the clock of the place. */
  minutes: number
}

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** The time of the place at a moment. */
export function placeTime(at: Date): PlaceTime {
  const read = Object.fromEntries(parts.formatToParts(at).map((p) => [p.type, p.value]))
  return {
    // While a year is typed in, it goes through years such as 2, which come with no zeros.
    day: `${read.year?.padStart(4, '0')}-${read.month}-${read.day}`,
    minutes: Number(read.hour) * 60 + Number(read.minute),
  }
}

/**
 * The moment of a time of the place, or undefined when `day` is no day. An hour that the change of
 * clocks skips is read as the one after it, and one that comes twice as one of the two.
 */
export function momentOf({ day, minutes }: PlaceTime): Date | undefined {
  const midnight = Date.parse(`${day}T00:00:00Z`)
  if (Number.isNaN(midnight)) return undefined
  const asUtc = midnight + minutes * MINUTE_MS
  const offsetAt = (time: number) => {
    const read = placeTime(new Date(time))
    return Date.parse(`${read.day}T00:00:00Z`) + read.minutes * MINUTE_MS - time
  }
  // The offset where the clock would be, then the one there really is.
  const near = asUtc - offsetAt(asUtc)
  return new Date(asUtc - offsetAt(near))
}

/** Minutes as `08:05`. */
export function clockText(minutes: number): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`
}
