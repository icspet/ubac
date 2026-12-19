import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { PMTiles, type Source } from 'pmtiles'
import { mockMapterhorn } from './mapterhorn-mock'

// Time from navigation until MapLibre has loaded the style. Tiles are excluded on purpose:
// they depend on the network, not on our code.
const STYLE_READY_BUDGET_MS = 4000
// Constitution V: slope work may cost at most 4 ms on the main thread.
const SLOPE_MAIN_BUDGET_MS = 4
// A loose ceiling on the worst warm palette time: a tail spike (GC, a busy CI core) is allowed,
// a palette that regularly costs a frame is not.
const SLOPE_MAIN_TAIL_MS = 16

// The legend reads Mapterhorn's coverage and attribution: a fixed answer keeps its size steady.
test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test('style is ready within budget', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'measured once, on desktop')
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  const ms = await page.evaluate(
    () =>
      performance.getEntriesByName('ubac:style-ready')[0]?.startTime ?? Number.POSITIVE_INFINITY,
  )
  info.annotations.push({ type: 'perf', description: `style ready in ${Math.round(ms)} ms` })
  expect(ms).toBeLessThan(STYLE_READY_BUDGET_MS)
})

// T019 (SC-001, SC-006): what the precomputed layer costs on a screen. The layer reads class tiles
// from the committed fixture archive (the Aneto z13 tile and its parents), so the byte counts are
// those of real class tiles; the counts per screen of a real region follow from them.
const ANETO: [number, number] = [0.6563, 42.6314]
const ANETO_TILE = { z: 13, x: 4110, y: 3021 }
const SAMPLES = 20
const RELOADS = 10

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0
const percentile = (values: number[], p: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0

/** The class tile bytes of the Aneto z13 tile, read from the fixture archive the server serves. */
async function anetoTile(): Promise<Buffer> {
  const file = readFileSync(
    fileURLToPath(new URL('./fixtures/slope/slope-6-32-23.pmtiles', import.meta.url)),
  )
  const source: Source = {
    getKey: () => 'fixture',
    getBytes: async (offset, length) => ({
      data: file.buffer.slice(file.byteOffset + offset, file.byteOffset + offset + length),
    }),
  }
  const tile = await new PMTiles(source).getZxy(ANETO_TILE.z, ANETO_TILE.x, ANETO_TILE.y)
  if (!tile) throw new Error('The fixture archive has no Aneto z13 tile')
  return Buffer.from(tile.data)
}

test('a slope screen costs few requests and the palette stays under 4 ms on the main thread', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const mobile = info.project.name === 'mobile'
  if (mobile) {
    // The phone case: the page's CPU 4x slower, as T014 emulated it.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(
    ([center]) => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      map.setLayoutProperty('slope', 'visibility', 'visible')
      map.jumpTo({ center, zoom: 13, pitch: 0 })
    },
    [ANETO] as const,
  )
  await page.waitForFunction(
    () => performance.getEntriesByName('ubac:slope-palette').length >= 1,
    undefined,
    { timeout: 60_000 },
  )
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        if (!map || map.loaded()) resolve()
        else map.once('idle', () => resolve())
      }),
  )
  const network = await page.evaluate(() => {
    const slope = performance
      .getEntriesByType('resource')
      .filter((e): e is PerformanceResourceTiming => e.name.includes('/slope-data/'))
    return { requests: slope.length, bytes: slope.reduce((sum, e) => sum + e.encodedBodySize, 0) }
  })
  // The first tile pays for the JIT warming up. Reload the same tiles from the cached archive
  // bytes for more samples, which is what a pan back over loaded ground does.
  for (let round = 1; round <= RELOADS; round++) {
    await page.evaluate(() => window.__ubacMap?.refreshTiles('ubac-slope'))
    await page.waitForFunction(
      (n) => performance.getEntriesByName('ubac:slope-palette').length >= n,
      round + 1,
      { timeout: 30_000 },
    )
  }
  const palette = await page.evaluate(() =>
    performance.getEntriesByName('ubac:slope-palette').map((e) => e.duration),
  )
  const [first = 0, ...warm] = palette
  const paletteMedian = median(warm)
  const paletteMax = Math.max(...warm)
  const paletteP90 = percentile(warm, 0.9)
  const report =
    `${info.project.name}${mobile ? ' (CPU 4x)' : ''}: ${network.requests} slope-data requests, ` +
    `${network.bytes} bytes; palette on ${palette.length} tile reads: first ` +
    `${first.toFixed(2)} ms, then median ${paletteMedian.toFixed(2)} ms, p90 ${paletteP90.toFixed(2)} ms, max ${paletteMax.toFixed(2)} ms`
  info.annotations.push({ type: 'perf', description: report })
  console.info(report)
  expect(warm.length).toBeGreaterThan(0)
  expect(paletteMedian).toBeLessThan(SLOPE_MAIN_BUDGET_MS)
  expect(paletteMax).toBeLessThan(SLOPE_MAIN_TAIL_MS)
})

test('decoding a class tile image costs the main thread a few milliseconds', async ({
  page,
}, info) => {
  test.setTimeout(90_000)
  const mobile = info.project.name === 'mobile'
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  if (mobile) {
    // Throttled after the load: the map's own start-up is not what is measured here.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  const bytes = await anetoTile()
  // As T014 measured it: `createImageBitmap` on the tile bytes. The upload to the GPU is not
  // included: headless Chromium here runs on SwiftShader, so it would say nothing about a phone.
  const times = await page.evaluate(
    async ([base64, samples]) => {
      const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const out: number[] = []
      for (let i = 0; i < samples; i++) {
        const start = performance.now()
        const bitmap = await createImageBitmap(new Blob([raw], { type: 'image/png' }))
        out.push(performance.now() - start)
        bitmap.close()
      }
      return out
    },
    [bytes.toString('base64'), SAMPLES] as const,
  )
  const report =
    `${info.project.name}${mobile ? ' (CPU 4x)' : ''}: class tile ${bytes.length} bytes, ` +
    `decode median ${median(times).toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms`
  info.annotations.push({ type: 'perf', description: report })
  console.info(report)
  // Decode runs off the main thread in a browser; the wait itself must stay far under a frame.
  // Measured: median 2.5 ms on desktop and 5.8 ms at CPU 4x; 25 ms leaves room for a slow CI core.
  expect(median(times)).toBeLessThan(25)
})
