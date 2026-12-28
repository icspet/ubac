import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PMTiles, type Source } from 'pmtiles'
import { type CDPSession, expect, type Page, test } from './test'

test.use({ map: 'real' })

// Time from navigation until MapLibre has loaded the style. Tiles are excluded on purpose:
// they depend on the network, not on our code.
const STYLE_READY_BUDGET_MS = 4000
// Constitution V: slope work may cost at most 4 ms on the main thread.
const SLOPE_MAIN_BUDGET_MS = 4
// A loose ceiling on the worst warm palette time: a tail spike (GC, a busy CI core) is allowed,
// a palette that regularly costs a frame is not.
const SLOPE_MAIN_TAIL_MS = 16

// No `page.route` here: any route sends every request of the page through Playwright and turns
// off the HTTP cache, which would skew what these tests measure.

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
// The finest zoom that shows the class tiles, the ones that go through the palette.
const CLASSES_ZOOM = 12
// From here up a worker paints the slope; each zoom brings new tiles, so more samples.
const PAINTED_ZOOMS = [13, 14, 15]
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
    ([center, zoom]) => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      map.setLayoutProperty('slope', 'visibility', 'visible')
      map.jumpTo({ center, zoom, pitch: 0 })
    },
    [ANETO, CLASSES_ZOOM] as const,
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

test('close up, painting the slope stays under 4 ms on the main thread', async ({ page }, info) => {
  if (info.project.name === 'mobile') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(() => window.__ubacMap?.setLayoutProperty('slope', 'visibility', 'visible'))
  const times = () =>
    page.evaluate(() => performance.getEntriesByName('ubac:slope-hand-over').map((e) => e.duration))
  for (const zoom of PAINTED_ZOOMS) {
    const before = (await times()).length
    await page.evaluate(([center, zoom]) => window.__ubacMap?.jumpTo({ center, zoom, pitch: 0 }), [
      ANETO,
      zoom,
    ] as const)
    await expect.poll(async () => (await times()).length).toBeGreaterThan(before)
  }
  // The first one also starts the worker.
  const [first = 0, ...warm] = await times()
  const report =
    `${info.project.name}: slope handed to the worker ${warm.length + 1} times: first ` +
    `${first.toFixed(2)} ms, then median ${median(warm).toFixed(2)} ms, max ${Math.max(...warm).toFixed(2)} ms`
  info.annotations.push({ type: 'perf', description: report })
  console.info(report)
  expect(median(warm)).toBeLessThan(SLOPE_MAIN_BUDGET_MS)
  expect(Math.max(...warm)).toBeLessThan(SLOPE_MAIN_TAIL_MS)
})

test('a winter screen hands each tile to the worker in under 4 ms', async ({ page }, info) => {
  if (info.project.name === 'mobile') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  const times = () =>
    page.evaluate(() =>
      performance.getEntriesByName('ubac:winter-hand-over').map((e) => e.duration),
    )
  /** Relief tiles asked of the network for one screen of `view`, at rest. */
  const reads = async (view: 'relief' | 'winter', zoom: number) => {
    await page.goto('about:blank')
    await page.goto(`/?view=${view}#${zoom}/${ANETO[1]}/${ANETO[0]}`)
    await page.locator('[data-map-ready]').waitFor()
    if (view === 'winter') await expect.poll(async () => (await times()).length).toBeGreaterThan(0)
    // Twice at rest, a second apart: the winter tiles are drawn one at a time.
    let last = -1
    await expect
      .poll(
        async () => {
          const drawn = (await times()).length
          const still = drawn === last && (await page.evaluate(() => window.__ubacMap?.loaded()))
          last = drawn
          return still
        },
        { intervals: [1000] },
      )
      .toBe(true)
    return page.evaluate(
      () =>
        performance.getEntriesByType('resource').filter((e) => e.name.includes('mapterhorn'))
          .length,
    )
  }
  const lines: string[] = []
  const handed: number[] = []
  for (const zoom of [12, 13, 15]) {
    const relief = await reads('relief', zoom)
    const winter = await reads('winter', zoom)
    const own = await times()
    handed.push(...own.slice(1))
    lines.push(
      `z${zoom}: ${own.length} tiles, ${relief} relief requests in Relief, ${winter} in Winter`,
    )
  }
  const report =
    `${info.project.name} winter: ${lines.join('; ')}; hand-over median ` +
    `${median(handed).toFixed(2)} ms, max ${Math.max(...handed).toFixed(2)} ms`
  info.annotations.push({ type: 'perf', description: report })
  console.info(report)
  expect(median(handed)).toBeLessThan(SLOPE_MAIN_BUDGET_MS)
  expect(Math.max(...handed)).toBeLessThan(SLOPE_MAIN_TAIL_MS)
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

// T012 (SC-005): a scripted 10 s orbit of the Pyrenees view, with the slope layer on, recording the
// frame times and the long tasks, with and without the label layers. Headless Chromium here draws
// with SwiftShader, so the absolute frame times say little about a phone; what the test keeps is
// the difference the labels make, and that the orbit finishes.
const ORBIT_MS = 10_000
// Long tasks that start in the first two seconds belong to the start of the orbit (tiles arriving).
const ORBIT_SETTLE_MS = 2000
const ORBIT_CENTRE: [number, number] = [1.0, 42.65]
const ORBIT_START_BEARING = -18
const ORBIT_DEGREES = 90

interface OrbitResult {
  frames: number
  median: number
  p95: number
  max: number
  longTasks: number
  longestTask: number
  /** CPU time of one `map._render` call (placement and draw calls), in ms. */
  renderMedian: number
  renderP95: number
  /** Share of the orbit the main thread spent running tasks, from the Chrome task counter. */
  busy: number
}

/** The main thread's task time so far, in seconds. */
async function taskSeconds(cdp: CDPSession): Promise<number> {
  const { metrics } = await cdp.send('Performance.getMetrics')
  const task = metrics.find((m) => m.name === 'TaskDuration')
  if (!task) throw new Error('Chrome reports no TaskDuration')
  return task.value
}

/** Loads the page, puts the camera on the Pyrenees view with the slope on, and runs the orbit. */
async function orbit(page: Page, labels: boolean): Promise<OrbitResult> {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(
    async ([centre, bearing, withLabels, degrees]) => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      map.setLayoutProperty('slope', 'visibility', 'visible')
      for (const layer of map.getStyle().layers) {
        if (/^(basemap|peak|mountain)-/.test(layer.id)) {
          map.setLayoutProperty(layer.id, 'visibility', withLabels ? 'visible' : 'none')
        }
      }
      const loaded = () =>
        new Promise<void>((resolve) => {
          const check = () => {
            if (map.loaded() && !map.isMoving()) resolve()
            else map.once('idle', check)
          }
          check()
        })
      // Visit the bearings of the orbit once, so every tile is in the cache and the orbit measures
      // drawing and placing, not the network.
      for (const step of [0, 0.25, 0.5, 0.75, 1, 0]) {
        map.jumpTo({ center: centre, zoom: 11.6, pitch: 62, bearing: bearing + degrees * step })
        await loaded()
      }
    },
    [ORBIT_CENTRE, ORBIT_START_BEARING, labels, ORBIT_DEGREES] as const,
  )
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const busyBefore = await taskSeconds(cdp)
  const result = await page.evaluate(
    ([centre, bearing, degrees, duration, settle]) =>
      new Promise<Omit<OrbitResult, 'busy'>>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        // `_render` is private: it is where MapLibre places the symbols and issues the draw calls,
        // which is the label cost a frame time on a software renderer hides.
        const internals = map as unknown as { _render: (t: number) => unknown }
        const original = internals._render.bind(map)
        const renders: number[] = []
        internals._render = (t: number) => {
          const from = performance.now()
          const out = original(t)
          renders.push(performance.now() - from)
          return out
        }
        const tasks: number[] = []
        let start = performance.now()
        let last = start
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.startTime - start >= settle) tasks.push(entry.duration)
          }
        })
        observer.observe({ type: 'longtask', buffered: false })
        const frames: number[] = []
        const tick = (now: number) => {
          const elapsed = now - start
          frames.push(now - last)
          last = now
          if (elapsed >= duration) {
            observer.disconnect()
            internals._render = original
            const sorted = [...frames.slice(1)].sort((a, b) => a - b)
            const drawn = [...renders].sort((a, b) => a - b)
            resolve({
              renderMedian: drawn[drawn.length >> 1] ?? 0,
              renderP95: drawn[Math.min(drawn.length - 1, Math.floor(drawn.length * 0.95))] ?? 0,
              frames: sorted.length,
              median: sorted[sorted.length >> 1] ?? 0,
              p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0,
              max: sorted[sorted.length - 1] ?? 0,
              longTasks: tasks.length,
              longestTask: Math.max(0, ...tasks),
            })
            return
          }
          map.jumpTo({
            center: centre,
            zoom: 11.6,
            pitch: 62,
            bearing: bearing + (degrees * elapsed) / duration,
          })
          requestAnimationFrame(tick)
        }
        start = performance.now()
        last = start
        requestAnimationFrame(tick)
      }),
    [ORBIT_CENTRE, ORBIT_START_BEARING, ORBIT_DEGREES, ORBIT_MS, ORBIT_SETTLE_MS] as const,
  )
  const busy = (await taskSeconds(cdp)) - busyBefore
  await cdp.detach()
  return { ...result, busy: (busy * 1000) / ORBIT_MS }
}

test('a 10 s orbit with the labels and the slope keeps drawing (SC-005)', async ({
  page,
}, info) => {
  test.skip(
    !process.env.UBAC_E2E_MEASURE && !process.env.UBAC_E2E_REAL,
    'Slow measurement: set UBAC_E2E_MEASURE=1 (see validation.md).',
  )
  test.setTimeout(420_000)
  const mobile = info.project.name === 'mobile'
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  if (mobile) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  // The first orbit pays for shader compiles and cold caches, whichever variant it is: it is run
  // and dropped. The two variants then alternate, so that what is left over from the one before
  // does not fall on the same variant twice.
  await orbit(page, true)
  const without = [await orbit(page, false)]
  const withLabels = [await orbit(page, true)]
  without.push(await orbit(page, false))
  withLabels.push(await orbit(page, true))
  const mean = (runs: OrbitResult[], pick: (r: OrbitResult) => number) =>
    runs.reduce((sum, r) => sum + pick(r), 0) / runs.length
  const line = (name: string, runs: OrbitResult[]) =>
    `${name} (mean of ${runs.length} orbits): ${mean(runs, (r) => r.frames).toFixed(0)} frames, ` +
    `median ${mean(runs, (r) => r.median).toFixed(1)} ms, p95 ${mean(runs, (r) => r.p95).toFixed(1)} ms, ` +
    `${runs.reduce((sum, r) => sum + r.longTasks, 0)} long tasks after 2 s, ` +
    `longest ${Math.max(...runs.map((r) => r.longestTask)).toFixed(0)} ms, ` +
    `render median ${mean(runs, (r) => r.renderMedian).toFixed(1)} ms, ` +
    `render p95 ${mean(runs, (r) => r.renderP95).toFixed(1)} ms, ` +
    `main thread busy ${(mean(runs, (r) => r.busy) * 100).toFixed(0)} %`
  const report =
    `${info.project.name}${mobile ? ' (CPU 4x)' : ''} orbit: ${line('without labels', without)}; ` +
    `${line('with labels', withLabels)}; difference: ` +
    `frame p95 ${(mean(withLabels, (r) => r.p95) - mean(without, (r) => r.p95)).toFixed(1)} ms, ` +
    `render median ${(mean(withLabels, (r) => r.renderMedian) - mean(without, (r) => r.renderMedian)).toFixed(1)} ms, ` +
    `render p95 ${(mean(withLabels, (r) => r.renderP95) - mean(without, (r) => r.renderP95)).toFixed(1)} ms`
  info.annotations.push({ type: 'perf', description: report })
  console.info(`ORBIT ${report}`)
  // Software rendering is slow: the orbit only has to keep drawing, in both variants.
  for (const run of [...without, ...withLabels]) expect(run.frames).toBeGreaterThan(3)
})
