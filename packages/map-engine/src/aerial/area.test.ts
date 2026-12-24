import { describe, expect, it } from 'vitest'
import { coverageOf, servicesIn, tileRings } from './area'
import { AERIAL_SERVICES, type AerialServiceId, aerialService } from './services'

const tileAt = (lng: number, lat: number, z: number) => {
  const n = 2 ** z
  const rad = (lat * Math.PI) / 180
  return {
    z,
    x: Math.floor(((lng + 180) / 360) * n),
    y: Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n),
  }
}
const at = (id: AerialServiceId, lng: number, lat: number, z: number) =>
  coverageOf(aerialService(id).area, tileAt(lng, lat, z))

/** A footprint of about 100 m around a point. */
const spot = (lng: number, lat: number): [number, number][] => [
  [lng - 0.001, lat - 0.001],
  [lng + 0.001, lat - 0.001],
  [lng + 0.001, lat + 0.001],
  [lng - 0.001, lat + 0.001],
]
const seen = (lng: number, lat: number) => servicesIn(spot(lng, lat)).map((s) => s.id)

describe('which service has a place', () => {
  it('gives Aneto to Spain, Vignemale north to France and Andorra to the ICGC', () => {
    expect(seen(0.6564, 42.6314)).toEqual(['pnoa'])
    expect(seen(-0.147, 42.8)).toEqual(['ign'])
    expect(seen(1.4449, 42.5793)).toEqual(['icgc'])
    // Pas de la Casa town: Andorra, not the France beside it.
    expect(seen(1.7336, 42.5424)).toEqual(['icgc'])
    // Puigcerda is in Spain, Font-Romeu in France.
    expect(seen(1.928, 42.431)).toEqual(['pnoa'])
    expect(seen(2.038, 42.505)).toEqual(['ign'])
  })

  // About 1 km round the town: the nearest Spanish ground is 4 km off.
  it('does not give Spain the border of Andorra and France', () => {
    const view: [number, number][] = [
      [1.7276, 42.5374],
      [1.7396, 42.5374],
      [1.7396, 42.5474],
      [1.7276, 42.5474],
    ]
    expect(servicesIn(view).map((s) => s.id)).toEqual(['ign', 'icgc'])
    for (const z of [13, 14, 15]) expect(at('pnoa', 1.7336, 42.5424, z)).toBe('outside')
    // La Seu d'Urgell.
    expect(seen(1.457, 42.358)).toEqual(['pnoa'])
  })

  it('has no photo beyond the Pyrenees', () => {
    for (const [lng, lat] of [
      [6.87, 45.88],
      [-3.7, 40.4],
      [2.35, 48.85],
      [3.1, 42.4],
    ] as const)
      expect(seen(lng, lat)).toEqual([])
  })

  it('names the two sides of a view on the border', () => {
    const view: [number, number][] = [
      [-0.18, 42.74],
      [-0.1, 42.74],
      [-0.1, 42.8],
      [-0.18, 42.8],
    ]
    expect(servicesIn(view).map((s) => s.id)).toEqual(['pnoa', 'ign'])
  })
})

describe('what a tile needs', () => {
  it('passes a tile inside one country straight through', () => {
    expect(at('pnoa', 0.6564, 42.6314, 14)).toBe('inside')
    expect(at('ign', 0.6564, 42.6314, 14)).toBe('outside')
    expect(at('icgc', 0.6564, 42.6314, 14)).toBe('outside')
    expect(at('icgc', 1.52, 42.55, 14)).toBe('inside')
    // Andorra is a hole in Spain.
    expect(at('pnoa', 1.52, 42.55, 14)).toBe('outside')
  })

  it('cuts a tile on the border on both sides', () => {
    for (const id of ['icgc', 'ign'] as const) expect(at(id, 1.7336, 42.5424, 12)).toBe('border')
    // A whole country inside one tile is cut too.
    expect(at('icgc', 1.6, 42.55, 7)).toBe('border')
  })

  it('puts the border in the pixels of the tile', () => {
    const tile = tileAt(1.6, 42.55, 9)
    const rings = tileRings(aerialService('icgc').area, tile, 256)
    const xs = (rings[0] ?? []).filter((_, i) => i % 2 === 0)
    // Andorra is about 0.37 degrees wide, and a z9 tile 0.70.
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(100)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(160)
  })
})

describe('the services', () => {
  it('asks each one for a tile at its own address', () => {
    const tile = { z: 12, x: 2068, y: 1512 }
    const urls = Object.fromEntries(AERIAL_SERVICES.map((s) => [s.id, s.url(tile)]))
    expect(urls.pnoa).toContain('www.ign.es/wmts/pnoa-ma')
    expect(urls.pnoa).toContain('tilematrix=12&tilerow=1512&tilecol=2068')
    expect(urls.ign).toContain('data.geopf.fr/wmts')
    expect(urls.ign).toContain('TILEMATRIX=12&TILEROW=1512&TILECOL=2068')
    expect(urls.icgc).toBe(
      'https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/orto/MON3857NW/12/2068/1512.png',
    )
  })

  it('credits each source of what is seen in Andorra, in the words its licence asks', () => {
    const credit = aerialService('icgc').credit.join(', ')
    const words = credit.replace(/<[^>]+>/g, '')
    expect(words).toContain(
      'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH ' +
        '(Contains modified Copernicus Sentinel data 2024)',
    )
    expect(credit).toContain('href="https://cloudless.eox.at/license-non-commercial"')
    expect(words).toContain('CC BY-NC-SA 4.0')
    expect(words).toContain('ICGC base map')
    // Part of Andorra is the Spanish photo, served by the ICGC.
    expect(aerialService('icgc').credit).toEqual(
      expect.arrayContaining([...aerialService('pnoa').credit]),
    )
    expect(aerialService('pnoa').credit.join()).toContain('CC BY 4.0 scne.es')
    expect(aerialService('ign').credit.join()).toContain('Licence Ouverte 2.0')
  })
})
