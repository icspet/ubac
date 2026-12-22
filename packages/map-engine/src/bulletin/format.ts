import { formatReadingElevation } from '../slope/readout'
import type { Bound, Period } from './read'

const height = (bound: Bound) => (bound === 'treeline' ? 'treeline' : formatReadingElevation(bound))

/** Where a rating or a problem applies, from the bounds as published. */
export function bandLabel(lower: Bound | undefined, upper: Bound | undefined): string {
  if (lower === undefined)
    return upper === undefined ? 'Elevation not given' : `Below ${height(upper)}`
  if (upper === undefined) return `Above ${height(lower)}`
  if (typeof lower === 'number' && typeof upper === 'number') {
    return `${lower}–${formatReadingElevation(upper)}`
  }
  return `From ${height(lower)} to ${height(upper)}`
}

export const PERIOD_LABELS: Record<Period, string> = {
  all_day: '',
  earlier: 'Earlier in the day',
  later: 'Later in the day',
}

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

/** `2026-12-22` as "Tue 22 Dec". */
export const formatDay = (day: string) =>
  dayFormat.format(new Date(`${day}T12:00:00Z`)).replace(',', '')

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** "22 Dec, 18:00", in Central European time, as the day of the bulletin. */
export const formatValidity = (date: Date) => timeFormat.format(date)
