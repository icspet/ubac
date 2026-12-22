const FILES = 'https://static.avalanche.report/eaws_bulletins'

const parisDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The day in the Alps and the Pyrenees, whatever the clock of the device says: `YYYY-MM-DD`. */
export const bulletinDay = (now: Date) => parisDate.format(now)

const parisHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  hourCycle: 'h23',
})

/** Many services end the day's bulletin at 16:00 or 17:00. */
export const isLateInDay = (now: Date) => Number(parisHour.format(now)) >= 16

export function nextDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export const summaryUrl = (day: string) => `${FILES}/${day}/${day}.ratings.json`
export const serviceFileUrl = (day: string, service: string) =>
  `${FILES}/${day}/${day}-${service}.json`
