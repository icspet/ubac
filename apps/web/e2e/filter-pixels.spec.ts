import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { noisyCanvas } from './canvas-noise'
import { serveRanges } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

// Card #156, T004: the GPU paints the pixels the CPU functions of T003 give (FR-002).

type Results = { different: number; expected: number; matched: boolean }[]

let code = ''
test.beforeAll(async () => {
  const output = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: fileURLToPath(new URL('./pixels/filter-pixels.entry.ts', import.meta.url)),
        formats: ['iife'],
        name: 'filterPixelsEntry',
      },
    },
  })
  const [result] = Array.isArray(output) ? output : [output]
  if (!result || !('output' in result)) throw new Error('The test bundle was not built')
  code = result.output[0].code
})

async function load(page: Page) {
  const archive = readFileSync(new URL('./fixtures/dem/aneto-z10.pmtiles', import.meta.url))
  await page.route('**/filter-pixels.pmtiles', (route) => serveRanges(route, archive))
  // A file of the app's own origin, with no map running beside the test.
  await page.goto('/glyphs/README.md')
  await page.setContent('<!doctype html><title>Filter pixels</title>')
  await page.addScriptTag({ content: code })
}

function same(results: Results) {
  expect(results.filter((r) => r.different > 0)).toEqual([])
  for (const r of results) expect(r.matched).toBe(r.expected > 0)
  // Or the comparison would be of empty tiles.
  expect(results.filter((r) => r.expected > 0).length).toBeGreaterThan(results.length / 4)
}

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, 'the same shader on both')
})

test('paints real relief as the CPU reads it, at every limit', async ({ page }) => {
  await load(page)
  same(
    await page.evaluate(() =>
      (
        window as unknown as { filterPixels: { relief: (url: string) => Promise<Results> } }
      ).filterPixels.relief('/filter-pixels.pmtiles'),
    ),
  )
})

test('agrees on planes just either side of each slope and sector limit', async ({ page }) => {
  await load(page)
  same(
    await page.evaluate(() =>
      (
        window as unknown as { filterPixels: { limits: () => Promise<Results> } }
      ).filterPixels.limits(),
    ),
  )
})

// Card #315: finer than z13 the map paints between the pixels, and the card reads there.
test('paints z14 and z15 as the card reads them, across tile borders', async ({ page }) => {
  await load(page)
  for (const painting of ['finer', 'finerLimits'] as const) {
    same(
      await page.evaluate(
        (name) =>
          (
            window as unknown as { filterPixels: Record<string, (url: string) => Promise<Results>> }
          ).filterPixels[name]?.('/filter-pixels.pmtiles') as Promise<Results>,
        painting,
      ),
    )
  }
})

// Card #331: under z13 the classes answer for 30 degrees and more.
test('paints a tile under z13 as `matchFar` reads it', async ({ page }) => {
  await load(page)
  same(
    await page.evaluate(() =>
      (
        window as unknown as { filterPixels: { far: (url: string) => Promise<Results> } }
      ).filterPixels.far('/filter-pixels.pmtiles'),
    ),
  )
})

// Card #174: a flat plane is marked, a 20 degree one is not, and an edge whose neighbour is not in
// memory is left unmarked, as its slope reads too gentle.
test('marks flat planes only, and no edge it cannot be sure of', async ({ page }) => {
  await load(page)
  const results = await page.evaluate(() =>
    (window as unknown as { filterPixels: { flat: () => Promise<Results> } }).filterPixels.flat(),
  )
  expect(results.filter((r) => r.different > 0)).toEqual([])
  // In pairs: no side, four sides. The 2 degree planes first.
  expect(results.map((r) => r.expected)).toEqual([3844, 4096, 3844, 4096, 0, 0, 0, 0])
  for (const r of results) expect(r.matched).toBe(r.expected > 0)
})

// A texture with no room reads as flat ground, so the tile has to fail, and fail again.
test('refuses a tile with no room for its textures, the next time too', async ({ page }) => {
  await load(page)
  const { elevation, texture, framebuffer } = await page.evaluate(() =>
    (
      window as unknown as {
        filterPixels: {
          noRoom: () => Promise<Record<string, { thrown: string[]; deleted: number }>>
        }
      }
    ).filterPixels.noRoom(),
  )
  const refused = (what: string) =>
    Array.from({ length: 2 }, () => expect.stringContaining(`No room for ${what}`))
  expect(elevation?.thrown).toEqual(refused('the elevation texture centre'))
  // Each texture that got no room is given back.
  expect(elevation?.deleted).toBe(2)
  expect(texture?.thrown).toEqual(refused('the ground of the filter'))
  expect(framebuffer?.thrown).toEqual(refused('the ground of the filter'))
})

// An iPhone changed one value in seven of what was read from a canvas (2026-12-26): in elevation,
// up to hundreds of metres.
test('reads elevation to the last bit where a canvas has noise, or not at all', async ({
  browser,
  baseURL,
}) => {
  const read = async (options?: Parameters<typeof noisyCanvas>[1]) => {
    const page = await browser.newPage({ baseURL: baseURL ?? '' })
    if (options) await noisyCanvas(page, options)
    await load(page)
    const result = await page.evaluate(async () => {
      const { sum, canvasIsExact } = (
        window as unknown as {
          filterPixels: { sum: (url: string) => Promise<string>; canvasIsExact: () => boolean }
        }
      ).filterPixels
      const exact = canvasIsExact()
      return { exact, sum: await sum('/filter-pixels.pmtiles').catch((error) => String(error)) }
    })
    await page.close()
    return result
  }
  const plain = await read()
  expect(plain.exact).toBe(true)
  expect(plain.sum).toMatch(/^[0-9a-f]{64}$/)
  expect(await read({})).toEqual({ exact: false, sum: plain.sum })
  expect((await read({ noFrames: true })).sum).toContain('elevation cannot be read')
})
