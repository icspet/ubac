import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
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
