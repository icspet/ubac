import { crc32, deflateSync } from 'node:zlib'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { isMissingArchive } from './known-errors'
import { serveRanges, tileCentre } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'heights' })

// Spec 005, US1: the relief reads up to z15 and never turns into flat ground. Each level of the
// mock archives is a flat tile at its own altitude, so the height of the ground under a place says
// which level the map drew there.
const ALTITUDE = { planet: 1000, 13: 1300, 14: 1400, 15: 1500 }
/** The 3D terrain reads two zooms under the map's (MapLibre), so map zoom 17 draws z15. */
const ZOOM = 17
const EXAGGERATION = 1.3

/** Places in the Aneto region (6-32-23), each in its own z12 tile, with data down to one level. */
const PLACES = { z15: 2054, z14: 2056, z13: 2058, planet: 2060 }
const ROW = 1510
const z15Of = (x12: number) => ({ z: 15, x: x12 * 8 + 4, y: ROW * 8 + 4 })
const centreOf = (x12: number) => tileCentre(z15Of(x12))

/** A 512 px Terrarium PNG of one altitude. */
function flatTile(metres: number): Uint8Array {
  const v = Math.round((metres + 32768) * 256)
  const row = Buffer.alloc(1 + 512 * 3)
  for (let i = 0; i < 512; i++) row.set([(v >> 16) & 255, (v >> 8) & 255, v & 255], 1 + i * 3)
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(512, 0)
  header.writeUInt32BE(512, 4)
  header.set([8, 2], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array<Buffer>(512).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** All the tiles of `zoom` inside a z12 tile, at the altitude of that level. */
function block(zoom: 13 | 14 | 15, x12: number) {
  const side = 2 ** (zoom - 12)
  const data = flatTile(ALTITUDE[zoom])
  return Array.from({ length: side * side }, (_, n) => ({
    z: zoom,
    x: x12 * side + (n % side),
    y: ROW * side + Math.floor(n / side),
    data,
  }))
}

async function mockElevation(page: Page, regional: 'ok' | 'down') {
  const planet = writePmtiles(
    Object.values(PLACES).map((x) => ({ z: 12, x, y: ROW, data: flatTile(ALTITUDE.planet) })),
  )
  const fine = writePmtiles([
    ...block(13, PLACES.z15),
    ...block(14, PLACES.z15),
    ...block(15, PLACES.z15),
    ...block(13, PLACES.z14),
    ...block(14, PLACES.z14),
    ...block(13, PLACES.z13),
  ])
  await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) =>
    serveRanges(route, planet),
  )
  await page.route(/download\.mapterhorn\.com\/6-\d+-\d+\.pmtiles$/, (route) =>
    regional === 'ok'
      ? serveRanges(route, fine)
      : route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }),
  )
}

async function open(page: Page, [lng, lat]: [number, number]) {
  await page.goto(`/#${ZOOM}/${lat}/${lng}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** What the app logs as an error, less the label archives the fixture leaves out. */
function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && !isMissingArchive(m)) errors.push(m.text())
  })
  return errors
}

/** Metres of the ground the 3D terrain draws at a place. */
const ground = (page: Page, place: [number, number]) =>
  page.evaluate(
    ([at, exaggeration]) =>
      Math.round((window.__ubacMap?.queryTerrainElevation(at) ?? 0) / exaggeration),
    [place, EXAGGERATION] as const,
  )

test.describe('close-up relief (spec 005)', () => {
  test.beforeEach(({ page: _ }, info) => {
    test.skip(info.project.name !== 'desktop', 'the same data path on both screens')
  })

  for (const [level, x12] of Object.entries(PLACES)) {
    test(`draws the finest data there is: ${level}`, async ({ page }) => {
      const errors = collectErrors(page)
      await mockElevation(page, 'ok')
      const place = centreOf(x12)
      await open(page, place)
      const metres = level === 'planet' ? ALTITUDE.planet : ALTITUDE[Number(level.slice(1)) as 15]
      await expect.poll(() => ground(page, place), { timeout: 60_000 }).toBe(metres)
      expect(errors).toEqual([])
    })
  }

  test('keeps coarser relief and logs it when the fine archive answers 503', async ({ page }) => {
    const errors = collectErrors(page)
    await mockElevation(page, 'down')
    const place = centreOf(PLACES.z15)
    await open(page, place)
    await expect.poll(() => ground(page, place), { timeout: 60_000 }).toBe(ALTITUDE.planet)
    expect(errors.some((e) => /Cannot read the finest elevation.*503/.test(e))).toBe(true)
  })
})
