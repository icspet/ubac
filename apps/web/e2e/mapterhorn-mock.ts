import { readFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { encodeTile, square } from '../../../packages/map-engine/src/fixtures/encode-tile'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'

/**
 * Stands in for Mapterhorn's `coverage.pmtiles` and `attribution.json`, so the legend tests do
 * not depend on a third party staying the same. The coverage archive holds the z14 tiles given,
 * as a real archive holds vector tiles. The fixtures are real tiles and a real `attribution.json`
 * (see packages/map-engine/src/fixtures).
 */

const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../../packages/map-engine/src/fixtures/${name}`, import.meta.url)),
  )

/** The z14 tile under the Aneto, with four sources: MDT02 (2 m) is the finest. */
export const ANETO_COVERAGE = {
  z: 14,
  x: 8221,
  y: 6043,
  data: fixture('coverage-aneto-14-8221-6043.mvt'),
}

/** The same tile with the global 30 m model only. */
export const ANETO_COARSE = {
  ...ANETO_COVERAGE,
  data: encodeTile([{ source: 'glo30', rings: [square(0, 0, 4096, 4096)] }]),
}

/** Centre of a tile, as [lng, lat]. */
export function tileCentre({ z, x, y }: { z: number; x: number; y: number }): [number, number] {
  const n = 2 ** z
  const lng = ((x + 0.5) / n) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI
  return [lng, lat]
}
export const ANETO_VIEW = tileCentre(ANETO_COVERAGE)
/** On a glacier of the committed mountain archive, north of Aneto. [lng, lat]. */
export const ON_ICE: [number, number] = [0.6495, 42.6385]

const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }

export interface MapterhornMock {
  /** Requests seen, by file. */
  requests: { attribution: number; coverage: number }
}

/** Answers a range request on `archive`, as the CDN does for a PMTiles file. */
export async function serveRanges(route: Route, archive: Uint8Array) {
  const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range ?? '')
  if (!range) return route.fulfill({ status: 200, headers: CORS, body: Buffer.from(archive) })
  const start = Number(range[1])
  const end = Math.min(Number(range[2]), archive.length - 1)
  await route.fulfill({
    status: 206,
    headers: {
      ...CORS,
      'content-range': `bytes ${start}-${end}/${archive.length}`,
      'content-type': 'application/octet-stream',
    },
    body: Buffer.from(archive.subarray(start, end + 1)),
  })
}

/** Serves the committed DEM fixture (fixtures/dem) in place of Mapterhorn's planet archive. */
export async function mockDem(page: Page) {
  const archive = readFileSync(new URL('./fixtures/dem/aneto-z10.pmtiles', import.meta.url))
  await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) =>
    serveRanges(route, archive),
  )
}

export async function mockMapterhorn(
  page: Page,
  options: {
    tiles?: { z: number; x: number; y: number; data: Uint8Array }[]
    /** `fail`: the server answers 503. */
    attribution?: 'ok' | 'fail'
    coverage?: 'ok' | 'fail'
  } = {},
): Promise<MapterhornMock> {
  const { tiles = [ANETO_COVERAGE], attribution = 'ok', coverage = 'ok' } = options
  const seen: MapterhornMock['requests'] = { attribution: 0, coverage: 0 }

  await page.route('https://download.mapterhorn.com/attribution.json', async (route) => {
    seen.attribution++
    if (attribution === 'fail') return route.fulfill({ status: 503, headers: CORS, body: 'down' })
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: readFileSync(
        new URL('../../../packages/map-engine/src/fixtures/attribution.json', import.meta.url),
      ),
    })
  })

  // The writer labels its tiles as PNG; byte 99 of the header is the tile type, 1 is a vector tile.
  const archive = writePmtiles(tiles, { metadata: { name: 'Coverage' } })
  archive[99] = 1
  await page.route('https://download.mapterhorn.com/coverage.pmtiles', async (route) => {
    seen.coverage++
    if (coverage === 'fail') return route.fulfill({ status: 503, headers: CORS, body: 'down' })
    await serveRanges(route, archive)
  })
  return { requests: seen }
}
