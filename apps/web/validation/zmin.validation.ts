import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { type CDPSession, chromium, type Page } from '@playwright/test'
import { build } from 'vite'
import { test } from 'vitest'
import type { FirstReadResult, Job, SlopeTileResult } from './zmin.worker'

/**
 * T014: what does a slope tile cost when it is computed from z13 DEM tiles, at z12, z11 and
 * z10? Real downloads from Mapterhorn, real decode in Chromium, Horn and max-reduce from the
 * app's own functions. Run with `pnpm validate:zmin`. ZMIN_OUT keeps the raw results as JSON.
 * Prototype: it does not ship. Phone numbers are emulation (CDP CPU throttling, network
 * throttling), not a real phone.
 */
const log = (s = '') => console.log(s)

interface Profile {
  name: string
  /** CDP CPU throttling rate, 1 = none. */
  cpu: number
  /** Download, bytes per second, and round-trip latency in ms. -1: no throttling. */
  down: number
  latency: number
}
const mbps = (m: number) => (m * 1_000_000) / 8
const DESKTOP: Profile = { name: 'desktop', cpu: 1, down: -1, latency: 0 }
const PHONE_4G: Profile = {
  name: 'phone 4x CPU, 4G 9 Mbps 170 ms',
  cpu: 4,
  down: mbps(9),
  latency: 170,
}
const PHONE_3G: Profile = {
  name: 'phone 4x CPU, Fast 3G 1.6 Mbps 562 ms',
  cpu: 4,
  down: mbps(1.6),
  latency: 562.5,
}

const SPOTS = [
  { name: 'Aneto (Pyrenees)', lat: 42.6314, lon: 0.6563 },
  { name: 'Mont Blanc (Alps)', lat: 45.8326, lon: 6.8652 },
]

const tileAt = (lat: number, lon: number, z: number) => {
  const n = 2 ** z
  const x = Math.floor(((lon + 180) / 360) * n)
  const rad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)
  return { z, x, y }
}

async function bundle(): Promise<string> {
  const entry = fileURLToPath(new URL('./zmin.worker.ts', import.meta.url))
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry, formats: ['iife'], name: 'zmin', fileName: 'zmin' },
    },
  })
  const result = Array.isArray(out) ? out[0] : out
  if (!result || !('output' in result)) throw new Error('no bundle')
  const chunk = result.output.find((o) => o.type === 'chunk')
  if (!chunk || chunk.type !== 'chunk') throw new Error('no chunk')
  return chunk.code
}

async function serve() {
  const server = createServer((_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>zmin</title>')
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() }
}

interface Session {
  /** Runs a job in a dedicated worker. */
  worker: <T>(job: Job) => Promise<T>
  /** Runs a job on the main thread of the page. */
  main: <T>(job: Job) => Promise<T>
  close: () => Promise<void>
}

async function open(profile: Profile, code: string, url: string): Promise<Session> {
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
  })
  const page: Page = await browser.newPage()
  await page.goto(url)
  const cdp: CDPSession = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  if (profile.down >= 0) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.latency,
      downloadThroughput: profile.down,
      uploadThroughput: profile.down / 2,
    })
  }
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
  await page.addScriptTag({ content: code })
  await page.evaluate((src) => {
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
    let id = 0
    const pending = new Map<number, (m: { result?: unknown; error?: string }) => void>()
    w.onmessage = (e) => pending.get(e.data.id)?.(e.data)
    // biome-ignore lint/suspicious/noExplicitAny: test hook
    ;(window as any).zminWorker = (job: unknown) =>
      new Promise((resolve, reject) => {
        const n = ++id
        pending.set(n, (m) => (m.error ? reject(new Error(m.error)) : resolve(m.result)))
        w.postMessage({ id: n, job })
      })
  }, code)
  return {
    // biome-ignore lint/suspicious/noExplicitAny: serialised into the page
    worker: (job) => page.evaluate((j) => (window as any).zminWorker(j), job),
    // biome-ignore lint/suspicious/noExplicitAny: serialised into the page
    main: (job) => page.evaluate((j) => (window as any).zminRun(j), job),
    close: () => browser.close(),
  }
}

const mb = (b: number) => (b / 1e6).toFixed(2)
const f1 = (n: number) => n.toFixed(1)

/** Tiles a viewport touches at one zoom, flat map, worst alignment: ceil(w / 512) + 1. */
const gridTiles = (w: number, h: number) => ({
  cols: Math.ceil(w / 512) + 1,
  rows: Math.ceil(h / 512) + 1,
})

test('T014 Zmin and child-tile cap', async () => {
  const code = await bundle()
  const site = await serve()
  const out: Record<string, unknown> = {}
  const only = process.env.ZMIN_ONLY?.split(',')
  const run = (phase: string) => !only || only.includes(phase)

  // 1. Does throttling reach a worker? A busy loop and a 1 MB range request, per profile.
  if (run('probe')) {
    const rows: unknown[] = []
    for (const p of [DESKTOP, PHONE_4G, PHONE_3G]) {
      const s = await open(p, code, site.url)
      const worker = await s.worker<{ ms: number }>({ op: 'cpu-probe' })
      const main = await s.main<{ ms: number }>({ op: 'cpu-probe' })
      const url = 'https://download.mapterhorn.com/planet.pmtiles'
      const dlWorker = await s.worker<{ bytes: number; ms: number }>({
        op: 'probe',
        url,
        length: 1_000_000,
      })
      const dlMain = await s.main<{ bytes: number; ms: number }>({
        op: 'probe',
        url,
        length: 1_000_000,
      })
      rows.push({ profile: p.name, cpuWorkerMs: worker.ms, cpuMainMs: main.ms, dlWorker, dlMain })
      await s.close()
    }
    out.probe = rows
    log(`PROBE ${JSON.stringify(rows, null, 1)}`)
  }

  // 2. Per slope tile: z12, z11, z10 from z13 children, with the ring of side neighbours.
  const measure = async (p: Profile, mode: 'worker' | 'main', zooms: number[], spots = SPOTS) => {
    const s = await open(p, code, site.url)
    const rows: { spot: string; result: SlopeTileResult }[] = []
    for (const spot of spots) {
      for (const z of zooms) {
        const tile = tileAt(spot.lat, spot.lon, z)
        const result = await s[mode]<SlopeTileResult>({ op: 'slope-tile', tile, withRing: true })
        rows.push({ spot: spot.name, result })
        log(
          `${p.name} ${mode} ${spot.name} z${z}: ${result.children}+${result.ringTiles} tiles, ` +
            `${result.requests.total} req, ${mb(result.bytes.total)} MB, download ${f1(result.downloadMs)} ms, ` +
            `decode ${f1(result.decodeMs.total)} (med ${f1(result.decodeMs.median)}), horn ${f1(result.hornMs.total)} (med ${f1(result.hornMs.median)}), ` +
            `reduce ${f1(result.reduceMs)}, encode ${f1(result.encodeMs)}, cpu ${f1(result.cpuMs)} ms, missing ${result.missing}`,
        )
      }
    }
    await s.close()
    return rows
  }
  if (run('desktop')) out.desktop = await measure(DESKTOP, 'worker', [12, 11, 10])
  if (run('phone4g')) {
    out.phone4gMain = await measure(PHONE_4G, 'main', [12, 11, 10], SPOTS.slice(0, 1))
    out.phone4gWorker = await measure(PHONE_4G, 'worker', [12, 11, 10], SPOTS.slice(0, 1))
  }
  if (run('phone3g')) out.phone3gMain = await measure(PHONE_3G, 'main', [12, 11], SPOTS.slice(0, 1))

  // 3. First read of a regional archive and of the planet archive.
  if (run('first')) {
    const rows: unknown[] = []
    for (const p of [DESKTOP, PHONE_4G, PHONE_3G]) {
      const s = await open(p, code, site.url)
      for (const spot of SPOTS) {
        const regional = await s.worker<FirstReadResult>({
          op: 'first-read',
          tile: tileAt(spot.lat, spot.lon, 13),
          planet: false,
        })
        rows.push({ profile: p.name, spot: spot.name, kind: 'regional z13', ...regional })
        log(`FIRST ${p.name} ${spot.name} regional ${JSON.stringify(regional)}`)
      }
      const planet = await s.worker<FirstReadResult>({
        op: 'first-read',
        tile: tileAt(SPOTS[0]?.lat ?? 0, SPOTS[0]?.lon ?? 0, 12),
        planet: true,
      })
      rows.push({ profile: p.name, spot: 'planet z12', kind: 'planet', ...planet })
      log(`FIRST ${p.name} planet ${JSON.stringify(planet)}`)
      await s.close()
    }
    out.first = rows
  }

  // 3b. Precomputed option: one z10 tile of z13 data turned into class and degree tiles.
  if (run('precompute')) {
    const rows: unknown[] = []
    for (const p of [DESKTOP, PHONE_4G]) {
      const s = await open(p, code, site.url)
      const spot = SPOTS[0]
      const r = await s[p.cpu > 1 ? 'main' : 'worker']({
        op: 'precompute',
        tile: tileAt(spot?.lat ?? 0, spot?.lon ?? 0, 10),
      })
      rows.push({ profile: p.name, ...(r as object) })
      log(`PRECOMPUTE ${p.name} ${JSON.stringify(r)}`)
      await s.close()
    }
    out.precompute = rows
  }

  // 4. Per-screen tiles.
  const desk = gridTiles(1440, 900)
  const phone = gridTiles(390, 844)
  out.screens = { desktop: desk, phone }
  log(`SCREENS ${JSON.stringify(out.screens)}`)

  site.close()
  if (process.env.ZMIN_OUT) writeFileSync(process.env.ZMIN_OUT, JSON.stringify(out, null, 1))
}, 3_600_000)
