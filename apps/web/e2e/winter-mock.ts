import { randomBytes } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { PMTiles } from 'pmtiles'
import { terrarium } from '../../../packages/map-engine/src/slope/plane-fixture'
import { EARTH_CIRCUMFERENCE_M } from '../../../packages/map-engine/src/slope/slope'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { encodePng } from '../../../packages/slope-build/src/png'
import { serveRanges } from './mapterhorn-mock'

/**
 * An invented relief for the winter view, at every zoom it reads, in place of Mapterhorn: ridges
 * that run east to west, so that one face looks north and the other south. Every tile of a row is
 * the same, which keeps the archives small and quick to make.
 */

/** Inside the Aneto tiles of the slope fixture. [lng, lat]. */
export const CENTRE: [number, number] = [0.6563, 42.6314]

const SIZE = 512
/** Ground metres from a ridge to the next. */
const PERIOD = 1500
const BASE_HEIGHT = 2200
/** Over this zoom the app reads the regional archive. */
const PLANET_MAX_ZOOM = 12
const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }

const columnOf = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z)
const rowOf = (lat: number, z: number) =>
  Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z)

/** Height in metres at `south` ground metres from the top of the world. */
export type Relief = (south: number) => number

/** Faces of `degrees`, each way. */
export const ridges =
  (degrees: number): Relief =>
  (south) => {
    const along = Math.abs((south % PERIOD) - PERIOD / 2)
    return BASE_HEIGHT + Math.tan((degrees * Math.PI) / 180) * along
  }

async function row(z: number, y: number, relief: Relief, lat: number): Promise<Uint8Array> {
  const metres = (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (2 ** z * SIZE)
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let j = 0; j < SIZE; j++) {
    const [r, g, b] = terrarium(relief((y * SIZE + j + 0.5) * metres))
    for (let i = 0; i < SIZE; i++) rgba.set([r, g, b, 255], (j * SIZE + i) * 4)
  }
  return new Uint8Array(await encodePng(rgba, SIZE, SIZE))
}

/** Where the bytes of a tile lie in `archive`, as a reader asks for them. */
export async function offsetOf(
  archive: Uint8Array,
  z: number,
  x: number,
  y: number,
): Promise<number> {
  let last = -1
  const reader = new PMTiles({
    getKey: () => `winter-${z}-${x}-${y}`,
    getBytes: async (offset, length) => {
      last = offset
      return { data: archive.slice(offset, offset + length).buffer }
    },
  })
  if (!(await reader.getZxy(z, x, y))) throw new Error(`The mock has no tile ${z}/${x}/${y}`)
  return last
}

/** A row of tiles of one zoom, counted from the row of the centre. */
export interface Row {
  z: number
  row: number
}

/**
 * Serves `relief` at `zooms`, around `centre`. `broken` rows answer 503 until `restore` is called.
 */
export async function mockWinterDem(
  page: Page,
  {
    zooms,
    relief = ridges(30),
    centre = CENTRE,
    broken = [],
  }: { zooms: number[]; relief?: Relief; centre?: [number, number]; broken?: Row[] },
) {
  const [lng, lat] = centre
  const tiles: { z: number; x: number; y: number; data: Uint8Array }[] = []
  for (const z of zooms) {
    const [x, y] = [columnOf(lng, z), rowOf(lat, z)]
    for (let dy = -3; dy <= 3; dy++) {
      const data = await row(z, y + dy, relief, lat)
      for (let dx = -4; dx <= 4; dx++) tiles.push({ z, x: x + dx, y: y + dy, data })
    }
  }
  // The planet reader keeps the first 32 KB: padding puts every tile after them, so that each is
  // asked for by its own range.
  const metadata = { pad: randomBytes(48_000).toString('base64') }
  const archives = new Map<string, { bytes: Uint8Array; refused: Set<number> }>()
  let down = broken.length > 0
  for (const [file, holds] of [
    ['planet.pmtiles', (z: number) => z <= PLANET_MAX_ZOOM],
    ['6-32-23.pmtiles', (z: number) => z > PLANET_MAX_ZOOM],
  ] as const) {
    const kept = tiles.filter((tile) => holds(tile.z))
    if (!kept.length) continue
    const bytes = writePmtiles(kept, { metadata })
    const refused = new Set<number>()
    for (const { z, row: dy } of broken.filter((one) => holds(one.z))) {
      refused.add(await offsetOf(bytes, z, columnOf(lng, z), rowOf(lat, z) + dy))
    }
    archives.set(file, { bytes, refused })
  }
  const serve = (route: Route) => {
    const file = new URL(route.request().url()).pathname.slice(1)
    const archive = archives.get(file)
    if (!archive) return route.fulfill({ status: 404, headers: CORS })
    const from = /^bytes=(\d+)-/.exec(route.request().headers().range ?? '')?.[1]
    if (down && archive.refused.has(Number(from))) {
      return route.fulfill({ status: 503, headers: CORS })
    }
    return serveRanges(route, archive.bytes)
  }
  await page
    .context()
    .route('https://download.mapterhorn.com/*.pmtiles', (route) =>
      route.request().url().endsWith('coverage.pmtiles') ? route.fallback() : serve(route),
    )
  return {
    restore: () => {
      down = false
    },
  }
}
