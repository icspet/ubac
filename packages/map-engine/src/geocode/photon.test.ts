import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EUROPE_BBOX, MAX_RETRY_AFTER_S, parsePhoton, photonUrl, searchPhoton } from './photon'
import { type ResultType, type SearchResult, SearchUnavailableError } from './types'

describe('searchPhoton', () => {
  const view = { lng: 1, lat: 42, zoom: 10 }
  const answer = (retryAfter: string) => async () =>
    new Response('', { status: 429, headers: { 'retry-after': retryAfter } })
  const failure = (retryAfter: string) =>
    searchPhoton('aneto', view, new AbortController().signal, answer(retryAfter)).catch(
      (err: unknown) => err,
    )

  it('keeps a short Retry-After as it is', async () => {
    const err = await failure('5')
    expect(err).toBeInstanceOf(SearchUnavailableError)
    expect((err as SearchUnavailableError).retryAfter).toBe(5)
  })

  it('caps a long Retry-After so search comes back within a minute', async () => {
    const err = (await failure('86400')) as SearchUnavailableError
    expect(err.retryAfter).toBe(MAX_RETRY_AFTER_S)
  })

  it('ignores a Retry-After that is not a number of seconds', async () => {
    const err = (await failure('Wed, 21 Oct 2026 07:28:00 GMT')) as SearchUnavailableError
    expect(err.retryAfter).toBeUndefined()
  })
})

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
}

/** The 12 queries of SC-002, recorded from public Photon on 2026-12-19 with the Europe view. */
const QUERIES: { q: string; file: string; want: (r: SearchResult) => boolean }[] = [
  {
    q: 'ordino arcalis',
    file: 'photon-ordino-arcalis',
    want: (r) => r.name === 'Ordino-Arcalís' && r.type === 'Ski area',
  },
  {
    q: "pica d'estats",
    file: 'photon-pica-d-estats',
    want: (r) => r.name.startsWith("Pica d'Estats") && r.type === 'Peak',
  },
  { q: 'aneto', file: 'photon-aneto', want: (r) => r.name.includes('Aneto') && r.type === 'Peak' },
  {
    q: 'refugi de colomers',
    file: 'photon-refugi-de-colomers',
    want: (r) => r.name === 'Refugi de Colomèrs' && r.type === 'Hut',
  },
  {
    q: 'port de la bonaigua',
    file: 'photon-port-de-la-bonaigua',
    want: (r) => r.name === 'Port de la Bonaigua' && r.type === 'Pass',
  },
  {
    q: 'baqueira',
    file: 'photon-baqueira',
    want: (r) => r.name.includes('Baqueira') && r.type === 'Ski area',
  },
  {
    q: 'chamonix',
    file: 'photon-chamonix',
    want: (r) => r.name === 'Chamonix-Mont-Blanc' && r.type === 'Town',
  },
  { q: 'zermatt', file: 'photon-zermatt', want: (r) => r.name === 'Zermatt' && r.type === 'Town' },
  {
    q: 'dufourspitze',
    file: 'photon-dufourspitze',
    want: (r) => r.name === 'Dufourspitze' && r.type === 'Peak',
  },
  {
    q: 'vall de nuria',
    file: 'photon-vall-de-nuria',
    want: (r) => r.name.includes('Vall de Núria') && r.type !== 'Place' && r.type !== 'Hut',
  },
  {
    q: 'grossglockner',
    file: 'photon-grossglockner',
    want: (r) => r.name.endsWith('glockner') && r.type === 'Peak',
  },
  {
    q: 'mer de glace',
    file: 'photon-mer-de-glace',
    want: (r) => r.name === 'Mer de Glace' && r.type === 'Glacier',
  },
]

describe('photonUrl', () => {
  const url = new URL(photonUrl('ordino arcalis', { lng: 1.5512, lat: 42.6249, zoom: 11.6 }))

  it('asks the public Photon API and restricts the search to Europe', () => {
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api')
    expect(url.searchParams.get('bbox')).toBe('-25,34,45,72')
    expect(EUROPE_BBOX).toEqual([-25, 34, 45, 72])
  })

  it('sends the text, 10 results and the rounded view centre, and nothing else personal', () => {
    expect(url.searchParams.get('q')).toBe('ordino arcalis')
    expect(url.searchParams.get('limit')).toBe('10')
    expect(url.searchParams.get('lat')).toBe('42.6')
    expect(url.searchParams.get('lon')).toBe('1.6')
    expect(url.searchParams.get('zoom')).toBe('12')
    expect([...url.searchParams.keys()].sort()).toEqual([
      'bbox',
      'lat',
      'limit',
      'lon',
      'q',
      'zoom',
    ])
  })

  it('asks for local names: there is no lang parameter', () => {
    expect(url.searchParams.has('lang')).toBe(false)
  })

  it('trims the text and keeps the zoom inside Photon range', () => {
    const low = new URL(photonUrl('  aneto ', { lng: 0, lat: 0, zoom: 2.2 }))
    expect(low.searchParams.get('q')).toBe('aneto')
    expect(low.searchParams.get('zoom')).toBe('2')
    const high = new URL(photonUrl('x', { lng: 0, lat: 0, zoom: 22 }))
    expect(high.searchParams.get('zoom')).toBe('18')
  })
})

describe('parsePhoton', () => {
  it('turns a feature into a result with type, English country, point and extent', () => {
    const [first] = parsePhoton(fixture('photon-ordino-arcalis'))
    expect(first).toMatchObject({
      name: 'Ordino-Arcalís',
      type: 'Ski area',
      country: 'Andorra',
      point: [1.4912606, 42.6271621],
    })
    // Photon sends [west, north, east, south]; a result carries [west, south, east, north].
    expect(first?.extent).toEqual([1.4741019, 42.6164067, 1.5053804, 42.6383686])
  })

  it('names countries in English from the country code', () => {
    const results = parsePhoton(fixture('photon-dufourspitze'))
    expect(results[0]?.country).toBe('Switzerland')
    expect(results[0]?.extent).toBeUndefined()
  })

  it('keeps at most 6 results', () => {
    expect(parsePhoton(fixture('photon-aneto')).length).toBe(6)
  })

  it('gives each result its own id', () => {
    const ids = parsePhoton(fixture('photon-chamonix')).map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('returns nothing for an empty or malformed response', () => {
    expect(parsePhoton({ type: 'FeatureCollection', features: [] })).toEqual([])
    expect(parsePhoton({})).toEqual([])
    expect(parsePhoton(null)).toEqual([])
  })

  it('drops a feature without a name or a point', () => {
    const feature = (properties: object, coordinates: unknown) => ({
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates },
    })
    const out = parsePhoton({
      features: [
        feature({ osm_type: 'N', osm_id: 1, osm_key: 'natural', osm_value: 'peak' }, [1, 2]),
        feature(
          { osm_type: 'N', osm_id: 2, name: 'Ok', osm_key: 'natural', osm_value: 'peak' },
          [],
        ),
        feature(
          { osm_type: 'N', osm_id: 3, name: 'Fine', osm_key: 'natural', osm_value: 'peak' },
          [1, 2],
        ),
      ],
    })
    expect(out.map((r) => r.name)).toEqual(['Fine'])
  })
})

describe('type mapping', () => {
  const typeOf = (osm_key: string, osm_value: string): ResultType | undefined =>
    parsePhoton({
      features: [
        {
          properties: {
            osm_type: 'N',
            osm_id: 1,
            name: 'X',
            osm_key,
            osm_value,
            countrycode: 'FR',
          },
          geometry: { type: 'Point', coordinates: [1, 2] },
        },
      ],
    })[0]?.type

  it.each([
    ['natural', 'peak', 'Peak'],
    ['landuse', 'winter_sports', 'Ski area'],
    ['leisure', 'ski_resort', 'Ski area'],
    ['place', 'village', 'Village'],
    ['place', 'hamlet', 'Village'],
    ['place', 'town', 'Town'],
    ['place', 'city', 'Town'],
    ['tourism', 'alpine_hut', 'Hut'],
    ['tourism', 'wilderness_hut', 'Hut'],
    ['mountain_pass', 'yes', 'Pass'],
    ['natural', 'saddle', 'Pass'],
    ['natural', 'glacier', 'Glacier'],
    ['natural', 'valley', 'Valley'],
    ['place', 'locality', 'Place'],
    ['highway', 'bus_stop', 'Place'],
    ['shop', 'sports', 'Place'],
  ] as const)('%s=%s is a %s', (key, value, type) => {
    expect(typeOf(key, value)).toBe(type)
  })
})

describe('re-rank and the 12 queries of SC-002', () => {
  it.each(QUERIES)('"$q" has the place in the top 3', ({ file, want }) => {
    const top3 = parsePhoton(fixture(file)).slice(0, 3)
    expect(top3.some(want), top3.map((r) => `${r.name} (${r.type})`).join('; ')).toBe(true)
  })

  it('finds the place in the top 3 for 11 queries or more', () => {
    const hits = QUERIES.filter(({ file, want }) =>
      parsePhoton(fixture(file)).slice(0, 3).some(want),
    )
    expect(hits.length).toBeGreaterThanOrEqual(11)
  })

  it('puts the ski area before the village for "ordino arcalis" and the peak before a hamlet for "aneto"', () => {
    expect(parsePhoton(fixture('photon-ordino-arcalis'))[0]?.type).toBe('Ski area')
    expect(parsePhoton(fixture('photon-aneto'))[0]?.type).toBe('Peak')
  })

  it('puts streets and hotels after the named place', () => {
    const names = parsePhoton(fixture('photon-vall-de-nuria')).map((r) => r.name)
    const place = names.findIndex(
      (n) => n.includes('Vall de Núria') && !/^(Hotel|Avinguda|Carrer)/.test(n),
    )
    const street = names.findIndex((n) => /^(Hotel|Avinguda|Carrer)/.test(n))
    expect(place).toBeGreaterThanOrEqual(0)
    expect(street).toBeGreaterThan(place)
  })
})
