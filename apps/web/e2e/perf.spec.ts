import { expect, test } from '@playwright/test'

// Time from navigation until MapLibre has loaded the style. Tiles are excluded on purpose:
// they depend on the network, not on our code.
const STYLE_READY_BUDGET_MS = 4000
const SLOPE_MAIN_BUDGET_MS = 4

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

// Constitution V: slope work may cost at most 4 ms per tile on the main thread. The compute
// (Terrarium decode, Horn slope, classify) took about 20 ms per tile there, so it runs in
// workers (T008). `ubac:slope-main` is what the main thread still pays per tile: posting the
// bytes and taking the PNG back. The worker-side times are reported so a regression in the
// compute itself shows up in the annotations, but they are not a budget: they scale with the
// runner's CPU, and the main thread no longer waits for them.
// Since T029 the layer reads precomputed class tiles and this compute protocol is no longer
// registered, so nothing records `ubac:slope-main`. T033 deletes this test with the compute code;
// T019 measures the main-thread cost of the class tiles.
test('handing a slope tile to a worker and back costs the main thread under 4 ms', async ({
  page,
}, info) => {
  test.skip(true, 'compute protocol not registered since T029; removed by T033')
  test.skip(info.project.name !== 'desktop', 'measured once, on desktop')
  test.setTimeout(120_000)
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    map.setLayoutProperty('slope', 'visibility', 'visible')
    // Aneto, Pyrenees, at a zoom the DEM archive serves directly.
    map.jumpTo({ center: [0.6563, 42.6314], zoom: 11, pitch: 60 })
  })
  await page.waitForFunction(
    () => performance.getEntriesByName('ubac:slope-main').length >= 8,
    undefined,
    { timeout: 90_000 },
  )
  const stats = await page.evaluate(() => {
    const summary = (name: string) => {
      const ms = performance
        .getEntriesByName(name)
        .map((e) => e.duration)
        .sort((a, b) => a - b)
      return {
        n: ms.length,
        median: ms[Math.floor(ms.length / 2)] ?? Number.NaN,
        max: ms.at(-1) ?? 0,
      }
    }
    return Object.fromEntries(
      ['main', 'compute', 'decode', 'encode'].map((k) => [k, summary(`ubac:slope-${k}`)]),
    ) as Record<
      'main' | 'compute' | 'decode' | 'encode',
      { n: number; median: number; max: number }
    >
  })
  const fmt = (name: string, s: { median: number; max: number }) =>
    `${name} median ${s.median.toFixed(1)} ms, max ${s.max.toFixed(1)} ms`
  const report = [
    `${stats.main.n} tiles`,
    fmt('main thread', stats.main),
    fmt('worker compute', stats.compute),
    fmt('decode', stats.decode),
    fmt('encode', stats.encode),
  ].join('; ')
  info.annotations.push({ type: 'perf', description: report })
  console.info(`slope per tile: ${report}`)
  expect(stats.main.median).toBeLessThan(SLOPE_MAIN_BUDGET_MS)
})
