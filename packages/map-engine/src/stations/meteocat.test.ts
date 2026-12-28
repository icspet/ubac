import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { meteocatReadingsUrl, readMeteocat } from './meteocat'

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const READINGS = fixture('meteocat-readings.json')
const STATIONS = fixture('meteocat-stations.json')
const NOW = Date.parse('2026-12-28T18:00:00Z')

describe('Meteocat', () => {
  it('reads centimetres, hours as UTC and the station of its table', () => {
    const found = readMeteocat(READINGS, STATIONS, NOW)
    expect(found).toHaveLength(3)
    expect(found.find((s) => s.id === 'meteocat:Z1')).toEqual({
      id: 'meteocat:Z1',
      source: 'meteocat',
      name: 'Bonaigua',
      lat: 42.64691,
      lon: 0.98486,
      altitude: 2262,
      depthCm: 40,
      time: Date.parse('2026-12-28T17:00:00Z'),
    })
    expect(found.find((s) => s.id === 'meteocat:XR')?.depthCm).toBe(0)
  })

  it('takes the last value when the latest is empty, and drops one with no station', () => {
    const readings = [
      { codi_estacio: 'Z1', data_lectura: '2026-12-28T17:30:00.000', valor_lectura: '' },
      { codi_estacio: 'QQ', data_lectura: '2026-12-28T17:00:00.000', valor_lectura: '9' },
      ...READINGS,
    ]
    const found = readMeteocat(readings, STATIONS, NOW)
    expect(found).toHaveLength(3)
    expect(found.find((s) => s.id === 'meteocat:Z1')?.depthCm).toBe(40)
  })

  it('fails on an answer that is not a list', () => {
    expect(() => readMeteocat({ error: true }, STATIONS, NOW)).toThrow(/Meteocat/)
    expect(() => readMeteocat(READINGS, 'no', NOW)).toThrow(/Meteocat/)
  })

  it('asks for the snow depth of the last 48 hours, newest first', () => {
    const url = new URL(meteocatReadingsUrl(NOW))
    expect(url.searchParams.get('$where')).toBe(
      "codi_variable='38' AND data_lectura > '2026-12-26T18:00:00'",
    )
    expect(url.searchParams.get('$order')).toBe('data_lectura DESC')
    expect(url.searchParams.get('$limit')).toBe('5000')
    expect(url.searchParams.get('$select')).toBe('codi_estacio,data_lectura,valor_lectura')
  })
})
