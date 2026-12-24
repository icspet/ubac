import type { BrowserContext, Page } from '@playwright/test'

/** Stands in for Open-Meteo (spec 012): no test asks the real one. */
export const FORECAST_API = 'https://api.open-meteo.com/**'

const HOUR = 3600
/** 24 Dec 2026 06:00 and 00:00 UTC, moved to the day of the run. */
const RUN_AGE_HOURS = { dwd_icon_eu: 3, ecmwf_ifs: 9 }

/** The value of every hour, per field. A missing one is `null`. */
export type Hours = Partial<
  Record<
    | 'snowfall_icon_eu'
    | 'precipitation_icon_eu'
    | 'freezing_level_height_icon_eu'
    | 'snowfall_ecmwf_ifs'
    | 'precipitation_ecmwf_ifs',
    number | null
  >
>

export function forecastResponse(values: Hours = {}) {
  const first = Math.floor(Date.now() / 1000 / HOUR) * HOUR
  const time = Array.from({ length: 74 }, (_, i) => first + i * HOUR)
  const all = {
    // 24 h: 1.92 and 3.6 cm, so "1–4 cm". 72 h: 5.76 and 10.8 cm, so "5–11 cm".
    snowfall_icon_eu: 0.08,
    // The water of its snow and nothing more: no rain.
    precipitation_icon_eu: 0.11,
    freezing_level_height_icon_eu: 2450,
    snowfall_ecmwf_ifs: 0.15,
    // 0.5 mm, of which 0.29 mm are not snow: 6.9 mm in a day and 20.6 mm in three.
    precipitation_ecmwf_ifs: 0.5,
    ...values,
  }
  const hourly: Record<string, unknown> = { time }
  const hourly_units: Record<string, string> = { time: 'unixtime' }
  for (const [name, value] of Object.entries({ ...all, freezing_level_height_ecmwf_ifs: null })) {
    hourly[name] = time.map(() => value)
    hourly_units[name] = name.startsWith('snow') ? 'cm' : name.startsWith('freezing') ? 'm' : 'mm'
  }
  return { hourly, hourly_units }
}

export async function mockForecast(target: Page | BrowserContext, values: Hours = {}) {
  await target.route(FORECAST_API, (route) => {
    const model = /\/data\/(dwd_icon_eu|ecmwf_ifs)\//.exec(route.request().url())?.[1]
    if (!model) return route.fulfill({ json: forecastResponse(values) })
    const age = RUN_AGE_HOURS[model as keyof typeof RUN_AGE_HOURS]
    return route.fulfill({
      json: { last_run_initialisation_time: Math.floor(Date.now() / 1000) - age * HOUR },
    })
  })
}
