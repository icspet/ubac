/**
 * The forecast at a point, from Open-Meteo (spec 012, ADR-0006). The answer comes from outside, so
 * every field is checked, and what is not there stays apart from a zero.
 */

export const FORECAST_MODELS = [
  { id: 'icon_eu', name: 'ICON-EU', runs: 'dwd_icon_eu' },
  { id: 'ecmwf_ifs', name: 'ECMWF IFS', runs: 'ecmwf_ifs' },
] as const

type Model = (typeof FORECAST_MODELS)[number]

/** Open-Meteo gives the 0 °C level for this model alone. */
export const FREEZING_MODEL: Model = FORECAST_MODELS[0]

const API = 'https://api.open-meteo.com'
/** Decimals of the place sent: about 1 km (FR-002). */
const PLACE_DECIMALS = 2
const ELEVATION_STEP = 50
/** 72 hours ahead, the hour that has just ended, and one more for an answer kept past the hour. */
const HOURS_ASKED = 74
const HOUR_MS = 3_600_000
const UNITS = { snowfall: 'cm', rain: 'mm', freezing_level_height: 'm' } as const

type Variable = keyof typeof UNITS

export interface ForecastPlace {
  latitude: string
  longitude: string
  elevation: number
}

export function forecastPlace(
  point: { lat: number; lng: number },
  elevation: number,
): ForecastPlace {
  // `+ 0` so that a place just south of the equator is not written "-0.00".
  const rounded = (degrees: number) =>
    (Number(degrees.toFixed(PLACE_DECIMALS)) + 0).toFixed(PLACE_DECIMALS)
  return {
    latitude: rounded(point.lat),
    longitude: rounded(point.lng),
    elevation: Math.round(elevation / ELEVATION_STEP) * ELEVATION_STEP + 0,
  }
}

export function forecastUrl({ latitude, longitude, elevation }: ForecastPlace): string {
  return (
    `${API}/v1/forecast?latitude=${latitude}&longitude=${longitude}&elevation=${elevation}` +
    `&hourly=${Object.keys(UNITS).join(',')}` +
    `&models=${FORECAST_MODELS.map((m) => m.id).join(',')}` +
    `&timeformat=unixtime&forecast_hours=${HOURS_ASKED}`
  )
}

export const runTimeUrl = (model: Model) => `${API}/data/${model.runs}/static/meta.json`

export interface ForecastSeries {
  /** Unix seconds. Each value is of the hour that ends then. */
  time: number[]
  /** By field name, as `snowfall_icon_eu`; `null` is a missing value. */
  fields: Map<string, (number | null)[]>
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

function checked(value: unknown, variable: Variable): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return variable !== 'freezing_level_height' && value < 0 ? null : value
}

/** Throws when the answer is no forecast at all. A field that is wrong is only missing. */
export function parseForecast(json: unknown): ForecastSeries {
  const hourly = record(record(json)?.hourly)
  const units = record(record(json)?.hourly_units)
  const time = hourly?.time
  if (!hourly || !units || !Array.isArray(time) || !time.every(Number.isInteger)) {
    throw new Error('The forecast answer has no hours')
  }
  const fields = new Map<string, (number | null)[]>()
  for (const variable of Object.keys(UNITS) as Variable[]) {
    for (const { id } of FORECAST_MODELS) {
      const name = `${variable}_${id}`
      const series = hourly[name]
      if (units[name] !== UNITS[variable] || !Array.isArray(series)) continue
      if (series.length !== time.length) continue
      fields.set(
        name,
        series.map((value) => checked(value, variable)),
      )
    }
  }
  return { time: time as number[], fields }
}

export interface ModelValue {
  model: string
  value: number
}

export interface ForecastSummary {
  snow24: ModelValue[]
  snow72: ModelValue[]
  rain24: ModelValue[]
  rain72: ModelValue[]
  /** The highest 0 °C level of the next 24 hours, in metres. */
  freezing: number | null
}

/** The values of the `hours` that end after `now`, or nothing if any of them is missing. */
function window(series: ForecastSeries, field: string, now: number, hours: number) {
  const values = series.fields.get(field)
  const first = (Math.floor(now / HOUR_MS) + 1) * (HOUR_MS / 1000)
  const start = series.time.indexOf(first)
  if (!values || start < 0) return undefined
  const found: number[] = []
  for (let i = 0; i < hours; i++) {
    const value = values[start + i]
    if (series.time[start + i] !== first + i * (HOUR_MS / 1000) || typeof value !== 'number') {
      return undefined
    }
    found.push(value)
  }
  return found
}

export function summarise(series: ForecastSeries, now: number): ForecastSummary {
  const sums = (variable: Variable, hours: number) =>
    FORECAST_MODELS.flatMap(({ id, name }) => {
      const values = window(series, `${variable}_${id}`, now, hours)
      return values ? [{ model: name, value: values.reduce((a, b) => a + b, 0) }] : []
    })
  const levels = window(series, `freezing_level_height_${FREEZING_MODEL.id}`, now, 24)
  return {
    snow24: sums('snowfall', 24),
    snow72: sums('snowfall', 72),
    rain24: sums('rain', 24),
    rain72: sums('rain', 72),
    freezing: levels ? Math.max(...levels) : null,
  }
}

/** Without the noise of adding tenths, so that 3 is not rounded up to 4. */
const exact = (value: number) => Math.round(value * 1000) / 1000

/**
 * From the lower model to the higher, in whole units, the low one rounded down and the high one up
 * (FR-003). Null with no value: nothing to write is not a zero.
 */
export function amountText(values: readonly ModelValue[], unit: 'cm' | 'mm'): string | null {
  if (values.length === 0) return null
  const amounts = values.map((v) => exact(v.value))
  const [low, high] = [Math.min(...amounts), Math.max(...amounts)]
  if (high === 0) return `0 ${unit}`
  if (high < 0.5) return `under 1 ${unit}`
  const [from, to] = [Math.floor(low), Math.ceil(high)]
  return from === to ? `${to} ${unit}` : `${from}–${to} ${unit}`
}

/** The name of the model when it is the only one with a value. */
export const onlyModel = (values: readonly ModelValue[]): string | undefined =>
  values.length === 1 ? values[0]?.model : undefined

/** When a model's run started, in milliseconds, or nothing if the file does not say. */
export function parseRunTime(json: unknown, now: number): number | undefined {
  const seconds = record(json)?.last_run_initialisation_time
  if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds <= 0) return undefined
  const ms = seconds * 1000
  return ms <= now + HOUR_MS ? ms : undefined
}

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** "24 Dec, 07:00", in the time of the device. */
export const formatForecastTime = (ms: number) => timeFormat.format(ms)
