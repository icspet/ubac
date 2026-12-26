/** Days as `2026-12-26` and months as `2026-12`, with no time and no zone of their own. */

const DAY_MS = 86_400_000

const read = (day: string) => new Date(`${day}T00:00:00Z`)
const write = (date: Date) => date.toISOString().slice(0, 10)

export const monthOf = (day: string) => day.slice(0, 7)

export const addDays = (day: string, count: number) =>
  write(new Date(read(day).getTime() + count * DAY_MS))

/** The same day of another month, or its last one when it is shorter. */
export function addMonths(day: string, count: number): string {
  const date = read(day)
  const wanted = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + count)
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(wanted, last))
  return write(date)
}

/** 0 for Monday to 6 for Sunday. */
export const weekday = (day: string) => (read(day).getUTCDay() + 6) % 7

/**
 * The weeks of a month from Monday, with null where a day is of another month. Always six, so that
 * the calendar is as tall in every month and its buttons stay where they are.
 */
export function weeksOf(month: string): (string | null)[][] {
  const first = `${month}-01`
  const start = weekday(first)
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => {
      const day = addDays(first, week * 7 + i - start)
      return monthOf(day) === month ? day : null
    }),
  )
}

const text = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
  return (day: string) => format.format(read(day)).replaceAll(',', '')
}

/** "Sat 26 Dec 2026" */
export const dayText = text({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
/** "Saturday 26 December 2026", for a screen reader. */
export const longDayText = text({
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const monthName = text({ month: 'long', year: 'numeric' })
/** "December 2026" */
export const monthText = (month: string) => monthName(`${month}-01`)

export const WEEKDAYS = [
  ['Mo', 'Monday'],
  ['Tu', 'Tuesday'],
  ['We', 'Wednesday'],
  ['Th', 'Thursday'],
  ['Fr', 'Friday'],
  ['Sa', 'Saturday'],
  ['Su', 'Sunday'],
] as const
