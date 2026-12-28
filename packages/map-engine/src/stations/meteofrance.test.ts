import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { nivoFiles, readNivo } from './meteofrance'

// Seven rows of the file of 2026-12-28, last first.
const CSV = readFileSync(new URL('./fixtures/nivo.csv', import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-28T12:00:00Z')

const byName = (stations: ReturnType<typeof readNivo>) =>
  Object.fromEntries(stations.map((s) => [s.name, s]))

describe('the Météo-France file', () => {
  it('reads metres as whole centimetres, UTC hours and the altitude', () => {
    expect(byName(readNivo([CSV], NOW))['SERRE CHE-CHANTEMERLE']).toEqual({
      id: 'meteofrance:7925',
      source: 'meteofrance',
      name: 'SERRE CHE-CHANTEMERLE',
      lat: 44.9245,
      lon: 6.571333,
      altitude: 1905,
      depthCm: 26,
      time: Date.parse('2026-12-27T09:11:00Z'),
    })
  })

  it('takes the last reading that has a depth when the latest box is empty', () => {
    expect(byName(readNivo([CSV], NOW)).Guzet).toMatchObject({
      depthCm: 40,
      time: Date.parse('2026-12-26T07:27:00Z'),
    })
  })

  it('takes the latest of two hours, in whatever order the rows come', () => {
    expect(byName(readNivo([CSV], NOW))['SUPER DEVOLUY']?.depthCm).toBe(63)
  })

  it('finds the columns by name', () => {
    const swapped =
      'ht_neige;name;geo_id_wmo;lat;lon;Altitude;validity_time\n0.0;X;1;42;1;;2026-12-28T06:00:00Z\n'
    expect(readNivo([swapped], NOW)).toEqual([
      expect.objectContaining({ name: 'X', depthCm: 0, altitude: null }),
    ])
  })

  it('reads Windows line ends', () => {
    expect(readNivo([CSV.replaceAll('\n', '\r\n')], NOW)).toEqual(readNivo([CSV], NOW))
  })

  it('fails on an answer that is not the file', () => {
    expect(() => readNivo(['<html>Not found</html>'], NOW)).toThrow(/column/i)
  })

  it('joins the files of two years', () => {
    const [head = '', ...rows] = CSV.trim().split('\n')
    const january = `${head}\n${rows[0]?.replace(/2026-12-2\dT/g, '2027-01-01T')}\n`
    const now = Date.parse('2027-01-01T12:00:00Z')
    const found = readNivo([january, CSV], now)
    expect(found).toHaveLength(3)
    expect(Math.max(...found.map((s) => s.time))).toBeGreaterThan(
      Date.parse('2027-01-01T00:00:00Z'),
    )
  })
})

describe('the files to ask for', () => {
  const asked = (now: string) =>
    nivoFiles(Date.parse(now)).map(({ url, mayBeMissing }) => [url.slice(-16), mayBeMissing])

  it('is the file of the UTC year', () => {
    expect(asked('2026-12-31T23:59:59Z')).toEqual([['nivo_2026.csv.gz', false]])
    expect(asked('2027-01-03T00:00:00Z')).toEqual([['nivo_2027.csv.gz', false]])
  })

  it.each(['2027-01-01T00:00:00Z', '2027-01-02T23:59:59Z'])(
    'is that of the year before too on %s, when the new one may not be there',
    (now) => {
      expect(asked(now)).toEqual([
        ['nivo_2027.csv.gz', true],
        ['nivo_2026.csv.gz', false],
      ])
    },
  )
})
