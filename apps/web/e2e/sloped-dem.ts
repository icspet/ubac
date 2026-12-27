import type { Page, Route } from '@playwright/test'
import { terrarium } from '../../../packages/map-engine/src/slope/plane-fixture'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { encodePng } from '../../../packages/slope-build/src/png'

/**
 * An invented relief at z13, the zoom the chart and the point card read: one tile by the Aneto whose
 * slope changes from north to south, and no data south of it.
 */

const Z = 13
const X = 4110
const Y = 3021
const SIZE = 512
type Bands = [untilRow: number, degrees: number][]

/** A 20 degree slope over a valley floor. */
export const VALLEY: Bands = [
  [256, 20],
  [512, 1],
]

/** Degrees of each band of pixel rows, north to south. */
const BANDS: Bands = [
  [150, 20],
  [250, 33],
  [300, 38],
  [350, 43],
  [400, 48],
  [SIZE, 10],
]

const lngOf = (x: number) => (x / 2 ** Z) * 360 - 180
const latOf = (y: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** Z))) * 180) / Math.PI
const CELL = (40075016.686 * Math.cos((latOf(Y + 0.5) * Math.PI) / 180)) / (2 ** Z * SIZE)

/** A point of the tile, down its middle by default; from 512 on it is outside, with no data. */
export const at = (row: number, column = SIZE / 2): [number, number] => [
  lngOf(X + column / SIZE),
  latOf(Y + row / SIZE),
]

async function tile(bands: Bands): Promise<Uint8Array> {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
  let height = 3000
  for (let row = 0; row < SIZE; row++) {
    const [, degrees] = bands.find(([until]) => row < until) as [number, number]
    height -= CELL * Math.tan((degrees * Math.PI) / 180)
    const [r, g, b] = terrarium(height)
    for (let col = 0; col < SIZE; col++) rgba.set([r, g, b, 255], (row * SIZE + col) * 4)
  }
  return new Uint8Array(await encodePng(rgba, SIZE, SIZE))
}

async function serveRanges(route: Route, archive: Uint8Array) {
  const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }
  const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range ?? '')
  if (!range) return route.fulfill({ status: 200, headers, body: Buffer.from(archive) })
  const start = Number(range[1])
  const end = Math.min(Number(range[2]), archive.length - 1)
  await route.fulfill({
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${archive.length}` },
    body: Buffer.from(archive.subarray(start, end + 1)),
  })
}

/**
 * `down`: the regional archive answers 503 until `restore` is called. `coarse`: there is no regional
 * archive, and the planet one has the relief at z12; `planet` serves that one beside the regional. `brokenNorth`:
 * there is a tile north of it, and it cannot be decoded.
 */
export async function mockSlopedDem(
  page: Page,
  options: {
    down?: boolean
    coarse?: boolean
    planet?: boolean
    bands?: Bands
    brokenNorth?: boolean
  } = {},
) {
  const bands = options.bands ?? BANDS
  const tiles = [{ z: Z, x: X, y: Y, data: await tile(bands) }]
  if (options.brokenNorth) tiles.push({ z: Z, x: X, y: Y - 1, data: new Uint8Array([1, 2, 3]) })
  const archive = writePmtiles(tiles, { metadata: { name: 'Sloped' } })
  let down = options.down ?? false
  if (options.coarse || options.planet) {
    const planet = writePmtiles([{ z: Z - 1, x: X >> 1, y: Y >> 1, data: await tile(bands) }], {
      metadata: { name: 'Coarse' },
    })
    const url = 'https://download.mapterhorn.com/planet.pmtiles'
    // The profile worker's requests go through the context, the map's through the page.
    await page.route(url, (route) => serveRanges(route, planet))
    await page.context().route(url, (route) => serveRanges(route, planet))
  }
  await page.context().route('https://download.mapterhorn.com/6-32-23.pmtiles', (route) =>
    down || options.coarse
      ? route.fulfill({
          status: options.coarse ? 404 : 503,
          headers: { 'access-control-allow-origin': '*' },
        })
      : serveRanges(route, archive),
  )
  return {
    restore: () => {
      down = false
    },
  }
}
