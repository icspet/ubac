import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NOMINATIM_MIN_INTERVAL_MS, nominatimUrl, parseNominatim } from './nominatim'

const recorded: unknown = JSON.parse(
  readFileSync(new URL('./fixtures/nominatim-ordino-arcalis.json', import.meta.url), 'utf8'),
)

describe('nominatimUrl', () => {
  const url = new URL(nominatimUrl(' ordino arcalis '))

  it('asks the OSMF service for a search, limited to Europe, with a few results', () => {
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search')
    expect(url.searchParams.get('q')).toBe('ordino arcalis')
    expect(url.searchParams.get('format')).toBe('jsonv2')
    expect(url.searchParams.get('limit')).toBe('6')
    expect(url.searchParams.get('viewbox')).toBe('-25,72,45,34')
    expect(url.searchParams.get('bounded')).toBe('1')
  })

  it('never asks for autocomplete or anything personal', () => {
    expect([...url.searchParams.keys()].sort()).toEqual([
      'addressdetails',
      'bounded',
      'format',
      'limit',
      'q',
      'viewbox',
    ])
  })

  it('allows 1 request per second at most', () => {
    expect(NOMINATIM_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(1000)
  })
})

describe('parseNominatim', () => {
  it('maps the recorded response to the same result shape as Photon', () => {
    const [first] = parseNominatim(recorded)
    expect(first).toMatchObject({
      name: 'Ordino-Arcalís',
      type: 'Ski area',
      country: 'Andorra',
      point: [1.4912606, 42.6271621],
    })
    // Nominatim sends [south, north, west, east] as strings.
    expect(first?.extent).toEqual([1.4741019, 42.6164067, 1.5053804, 42.6383686])
  })

  it('returns nothing for a malformed response', () => {
    expect(parseNominatim({})).toEqual([])
    expect(parseNominatim(null)).toEqual([])
    expect(parseNominatim([{ lat: 'x', lon: 'y', name: 'A' }])).toEqual([])
  })
})
