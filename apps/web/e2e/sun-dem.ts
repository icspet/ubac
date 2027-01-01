import type { Page } from '@playwright/test'
import { terrarium } from '../../../packages/map-engine/src/slope/plane-fixture'
import { type PmtilesTile, writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { encodePng } from '../../../packages/slope-build/src/png'
import { serveRanges } from './mapterhorn-mock'

/**
 * An invented relief by the Aneto for the sun view: flat ground at 1,000 m, and at z12 a wall of
 * 1,500 m along the 30 rows from 200 of every tile. With the sun in the south at midday in December
 * its shadow takes the 240 rows north of it.
 */
const SIZE = 512
const Z = 12
const MIDDLE = { x: 2055, y: 1510 }
const MID = { x: 513, y: 377 }
const FAR = { x: 256, y: 188 }

async function picture(heightAt: (row: number) => number): Promise<Uint8Array> {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let row = 0; row < SIZE; row++) {
    const [r, g, b] = terrarium(heightAt(row))
    for (let i = row * SIZE; i < (row + 1) * SIZE; i++) rgba.set([r, g, b, 255], i * 4)
  }
  return new Uint8Array(await encodePng(rgba, SIZE, SIZE))
}

const around = (z: number, { x, y }: { x: number; y: number }, by: number, data: Uint8Array) =>
  Array.from({ length: (2 * by + 1) ** 2 }, (_, i) => ({
    z,
    x: x - by + (i % (2 * by + 1)),
    y: y - by + Math.floor(i / (2 * by + 1)),
    data,
  }))

/** A place in the middle tile, by its row. */
export function sunPlace(row: number): [number, number] {
  const n = 2 ** Z
  const y = MIDDLE.y + row / SIZE
  return [
    ((MIDDLE.x + 0.5) / n) * 360 - 180,
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI,
  ]
}
/** Behind the wall, and before it, at midday. */
export const IN_SHADE = sunPlace(140)
export const IN_SUN = sunPlace(255)
/** In view when the map is tilted, and only in a coarser picture. */
export const FAR_AWAY = sunPlace(-1000)
/** South of both, so that on a phone they stand over the legend and the map's credit. */
export const SUN_VIEW = `#12/${sunPlace(320)[1].toFixed(5)}/${sunPlace(320)[0].toFixed(5)}`

/** `hole`: there is no elevation in the middle tile. `down`: while it is true, no read arrives. */
export async function mockSunDem(page: Page, { hole = false, down = (): boolean => false } = {}) {
  const wall = await picture((row) => (row >= 200 && row < 230 ? 2500 : 1000))
  const flat = await picture(() => 1000)
  const tiles: PmtilesTile[] = [
    ...around(9, FAR, 3, flat),
    ...around(Z - 2, MID, 3, flat),
    ...around(Z, MIDDLE, 4, wall),
  ]
  const archive = writePmtiles(tiles, { metadata: { name: 'Sun' } })
  const holed = writePmtiles(
    tiles.filter(({ z, x, y }) => z !== Z || x !== MIDDLE.x || y !== MIDDLE.y),
    { metadata: { name: 'Sun with a hole' } },
  )
  await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) =>
    down() ? route.abort() : serveRanges(route, hole ? holed : archive),
  )
}
