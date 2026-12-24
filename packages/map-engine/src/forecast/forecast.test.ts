import { describe, expect, it } from 'vitest'
import {
  amountText,
  FORECAST_MODELS,
  forecastPlace,
  forecastUrl,
  onlyModel,
  parseForecast,
  parseRunTime,
  runTimeUrl,
  summarise,
} from './forecast'

const HOUR = 3600
/** 24 Dec 2026 09:00 UTC. The first entry is the hour that has just ended. */
const T0 = Date.UTC(2026, 11, 24, 9) / 1000
const NOW = (T0 + 20 * 60) * 1000

type Series = (number | null)[]
const hours = (value: number | null, n = 74): Series => Array.from({ length: n }, () => value)

function response(fields: Record<string, Series> = {}, n = 74) {
  const hourly: Record<string, unknown> = {
    time: Array.from({ length: n }, (_, i) => T0 + i * HOUR),
  }
  const hourly_units: Record<string, string> = { time: 'unixtime' }
  const all: Record<string, Series> = {
    snowfall_icon_eu: hours(0, n),
    precipitation_icon_eu: hours(0, n),
    freezing_level_height_icon_eu: hours(2000, n),
    snowfall_ecmwf_ifs: hours(0, n),
    precipitation_ecmwf_ifs: hours(0, n),
    freezing_level_height_ecmwf_ifs: hours(null, n),
    ...fields,
  }
  for (const [name, series] of Object.entries(all)) {
    hourly[name] = series
    hourly_units[name] = name.startsWith('snow') ? 'cm' : name.startsWith('freezing') ? 'm' : 'mm'
  }
  return { hourly, hourly_units }
}

const summary = (fields?: Record<string, Series>, now = NOW) =>
  summarise(parseForecast(response(fields)), now)

const values = (list: { value: number }[]) => list.map((v) => v.value)

/** A series of zeros with `value` at one index. */
const at = (index: number, value: number | null, fill = 0) =>
  hours(fill).map((v, i) => (i === index ? value : v))

describe('the request', () => {
  it('rounds the place to 0.01 degrees and the elevation to 50 m', () => {
    expect(forecastPlace({ lat: 42.636789, lng: 0.657123 }, 3404.4)).toEqual({
      latitude: '42.64',
      longitude: '0.66',
      elevation: 3400,
    })
    expect(forecastPlace({ lat: -0.001, lng: -0.001 }, -12).latitude).toBe('0.00')
  })

  it('carries the place, the elevation, the variables and the models, and nothing else', () => {
    const url = new URL(forecastUrl(forecastPlace({ lat: 45.8789, lng: 6.8872 }, 3612)))
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '45.88',
      longitude: '6.89',
      elevation: '3600',
      hourly: 'snowfall,precipitation,freezing_level_height',
      models: 'icon_eu,ecmwf_ifs',
      timeformat: 'unixtime',
      forecast_hours: '74',
    })
  })

  it('asks each model for its run time', () => {
    expect(FORECAST_MODELS.map(runTimeUrl)).toEqual([
      'https://api.open-meteo.com/data/dwd_icon_eu/static/meta.json',
      'https://api.open-meteo.com/data/ecmwf_ifs/static/meta.json',
    ])
  })
})

describe('the hours summed', () => {
  // Each value is the sum of the hour before its time: index 0 is past, index 1 ends at 10:00.
  it.each([
    [0, 0, 0],
    [1, 1, 1],
    [24, 1, 1],
    [25, 0, 1],
    [72, 0, 1],
    [73, 0, 0],
  ])('counts hour %i as %i in 24 h and %i in 72 h', (index, in24, in72) => {
    const s = summary({ snowfall_icon_eu: at(index, 1) })
    expect(values(s.snow24)[0]).toBe(in24)
    expect(values(s.snow72)[0]).toBe(in72)
  })

  it('moves the window when the hour has passed since the answer', () => {
    const later = (T0 + HOUR + 60) * 1000
    expect(values(summary({ snowfall_icon_eu: at(25, 1) }, later).snow24)[0]).toBe(1)
    expect(values(summary({ snowfall_icon_eu: at(73, 1) }, later).snow72)[0]).toBe(1)
  })

  it('starts after a time that falls on the hour', () => {
    const s = summary({ snowfall_icon_eu: at(1, 1) }, (T0 + HOUR) * 1000)
    expect(values(s.snow24)[0]).toBe(0)
  })

  it('takes the highest 0 degree level of the next 24 hours, from ICON-EU', () => {
    expect(summary({ freezing_level_height_icon_eu: at(24, 2650, 2000) }).freezing).toBe(2650)
    expect(summary({ freezing_level_height_icon_eu: at(25, 2650, 2000) }).freezing).toBe(2000)
  })
})

const names = (list: { model: string }[]) => list.map((v) => v.model)

describe('rain', () => {
  const rain = (fields: Record<string, Series>) => values(summary(fields).rain24)[0]

  it('counts showers, which the large-scale `rain` field leaves at 0', () => {
    const json = response({ precipitation_icon_eu: hours(2) })
    json.hourly.rain_icon_eu = hours(0)
    expect(values(summarise(parseForecast(json), NOW).rain24)[0]).toBe(48)
  })

  it('takes the water of the snow out of the precipitation: 0.7 cm of snow is 1 mm', () => {
    expect(rain({ snowfall_icon_eu: at(3, 0.7), precipitation_icon_eu: at(3, 3) })).toBeCloseTo(2)
  })

  it.each([
    ['0.1 mm over', 1.1],
    ['0.1 mm under', 0.9],
    ['nothing over', 1],
  ])('counts no rain in an hour of snow alone with %s of rounding noise', (_, precipitation) => {
    const fields = { snowfall_icon_eu: hours(0.7), precipitation_icon_eu: hours(precipitation) }
    expect(rain(fields)).toBe(0)
  })

  it('keeps 0.1 mm in an hour with no snow', () => {
    expect(rain({ precipitation_icon_eu: at(3, 0.1) })).toBeCloseTo(0.1)
  })

  it.each([['snowfall_icon_eu'], ['precipitation_icon_eu']])(
    'is missing for the hour with a null in %s',
    (field) => {
      expect(names(summary({ [field]: at(3, null) }).rain24)).toEqual(['ECMWF IFS'])
    },
  )
})

describe('missing data', () => {
  it('leaves out a sum with any hour of its window missing, and never reads it as 0', () => {
    const s = summary({ snowfall_icon_eu: at(30, null), precipitation_icon_eu: hours(1) })
    expect(names(s.snow24)).toEqual(['ICON-EU', 'ECMWF IFS'])
    expect(names(s.snow72)).toEqual(['ECMWF IFS'])
    expect(values(s.rain24)).toEqual([24, 0])
  })

  it('leaves out a model with nulls where the other has precipitation', () => {
    const s = summary({ snowfall_ecmwf_ifs: hours(null), precipitation_ecmwf_ifs: hours(1) })
    expect(names(s.snow24)).toEqual(['ICON-EU'])
    // Without its snow, what part of the precipitation fell as rain is not known.
    expect(names(s.rain24)).toEqual(['ICON-EU'])
  })

  it('has nothing when no model gives a value', () => {
    const s = summary({
      snowfall_icon_eu: hours(null),
      snowfall_ecmwf_ifs: hours(null),
      freezing_level_height_icon_eu: at(3, null, 2000),
    })
    expect(s.snow24).toEqual([])
    expect(s.freezing).toBeNull()
  })

  it('leaves out what an answer cut short does not reach', () => {
    const s = summarise(parseForecast(response({}, 30)), NOW)
    expect(s.snow24).toHaveLength(2)
    expect(s.snow72).toEqual([])
  })

  it('takes a gap in the hours as missing', () => {
    const json = response()
    const time = json.hourly.time as number[]
    time.splice(40, 1, (time[40] as number) + 7)
    expect(summarise(parseForecast(json), NOW).snow72).toEqual([])
  })

  it.each([
    ['a text', '3' as unknown as number],
    ['a negative amount', -1],
    ['no number', Number.NaN],
  ])('takes %s as missing', (_, bad) => {
    expect(summary({ snowfall_icon_eu: at(3, bad) }).snow24.map((v) => v.model)).toEqual([
      'ECMWF IFS',
    ])
  })

  it('takes a field in another unit, or of another length, as missing', () => {
    const json = response({ precipitation_icon_eu: hours(0, 10) })
    json.hourly_units.snowfall_icon_eu = 'inch'
    const s = summarise(parseForecast(json), NOW)
    expect(s.snow24.map((v) => v.model)).toEqual(['ECMWF IFS'])
    expect(s.rain24.map((v) => v.model)).toEqual(['ECMWF IFS'])
  })

  it.each([
    ['snowfall_icon_eu', 51, 'snow24'],
    ['snowfall_icon_eu', 1e300, 'snow24'],
    ['precipitation_icon_eu', 351, 'rain24'],
    ['freezing_level_height_icon_eu', 10_001, 'freezing'],
    ['freezing_level_height_icon_eu', -501, 'freezing'],
  ] as const)('takes an impossible %s of %f as missing', (field, bad, shown) => {
    const s = summary({ [field]: at(3, bad) })
    if (shown === 'freezing') expect(s.freezing).toBeNull()
    else expect(names(s[shown])).toEqual(['ECMWF IFS'])
  })

  it.each([
    ['nothing', null],
    ['a text', 'busy'],
    ['an error', { error: true, reason: 'x' }],
    ['no times', { hourly: {}, hourly_units: {} }],
    ['times that are no numbers', { hourly: { time: ['a'] }, hourly_units: {} }],
  ])('rejects %s', (_, json) => {
    expect(() => parseForecast(json)).toThrow(/forecast/i)
  })
})

describe('the range shown', () => {
  const two = (a: number, b: number) =>
    amountText(
      [
        { model: 'ICON-EU', value: a },
        { model: 'ECMWF IFS', value: b },
      ],
      'cm',
    )

  it.each([
    [0, 0, '0 cm'],
    [0, 0.07, 'under 1 cm'],
    [0.2, 0.49, 'under 1 cm'],
    [0, 0.5, '0–1 cm'],
    [2.1, 3.2, '2–4 cm'],
    [4.2, 2.8, '2–5 cm'],
    [3, 3, '3 cm'],
    [2.9999999999, 3.0000000001, '3 cm'],
    [0, 12.3, '0–13 cm'],
  ])('writes %f and %f as %s', (a, b, text) => {
    expect(two(a, b)).toBe(text)
  })

  it('names the one model there is, and writes nothing without any', () => {
    const one = [{ model: 'ICON-EU', value: 2.4 }]
    expect(amountText(one, 'mm')).toBe('2–3 mm')
    expect(onlyModel(one)).toBe('ICON-EU')
    expect(onlyModel([...one, { model: 'ECMWF IFS', value: 1 }])).toBeUndefined()
    expect(amountText([], 'cm')).toBeNull()
  })
})

describe('the run time', () => {
  it('reads it in milliseconds', () => {
    expect(parseRunTime({ last_run_initialisation_time: T0 }, NOW)).toBe(T0 * 1000)
  })

  it.each([
    [null],
    [{}],
    [{ last_run_initialisation_time: '1798070400' }],
    [{ last_run_initialisation_time: 0 }],
    [{ last_run_initialisation_time: T0 + 2 * 86_400 }],
  ])('has none for %j', (json) => {
    expect(parseRunTime(json, NOW)).toBeUndefined()
  })
})
