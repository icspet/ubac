// Builds the app, serves the build with the measuring page, and measures.
//   pnpm perf              this computer, with its real GPU, desktop and phone-sized windows
//   pnpm perf --phone      serves on the local network and prints the address to open on a phone
// Options: --skip-build, --seconds=6, --rounds=2, --window=desktop or phone-size,
// --only="all,no labels" for the close orbit with those variants alone (no flights), and --zoom=15
// for the zoom of that close orbit (13.2 by default). --view=winter measures what a view draws.
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

const args = process.argv.slice(2)
const option = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const phone = args.includes('--phone')
const query = `seconds=${option('seconds', '6')}&rounds=${option('rounds', '2')}&only=${encodeURIComponent(option('only', ''))}&zoom=${option('zoom', '13.2')}${option('view', '') && `&view=${option('view', '')}`}`
const root = fileURLToPath(new URL('..', import.meta.url))

process.env.UBAC_PERF = '1'
// The measuring page moves the map through `window.__ubacMap`, which only such a build has. With
// --skip-build, the build in `dist` must have been made this way.
process.env.VITE_TEST_HOOKS = '1'
if (!args.includes('--skip-build')) await build({ root, logLevel: 'warn' })
const server = await preview({ root, preview: { port: 4180, strictPort: true, host: phone } })

if (phone) {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
  console.info('Open one of these on the phone, on the same wifi (Ctrl+C here to stop):')
  for (const { address } of addresses)
    console.info(`  http://${address}:4180/perf?device=iphone-13&${query}`)
} else {
  const browser = await chromium.launch({
    // The full browser in headless mode: the default headless shell draws without the GPU. No frame
    // limit, so a cost shows up even when every frame fits in the 60 Hz of the screen.
    channel: 'chromium',
    args: ['--enable-gpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
  })
  const windows = {
    desktop: { viewport: { width: 1440, height: 900 } },
    'phone-size': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true },
  }
  for (const [name, options] of Object.entries(windows)) {
    if (option('window', name) !== name) continue
    const page = await browser.newPage(options)
    await page.goto(`http://localhost:4180/perf?device=${name}&${query}`)
    await page.waitForFunction(() => window.__ubacPerf, undefined, { timeout: 600_000 })
    const result = await page.evaluate(() => window.__ubacPerf)
    await page.close()
    if (result.error) {
      console.error(`${name}: ${result.error}`)
      process.exitCode = 1
      continue
    }
    console.info(`\n${name} on ${result.gpu}`)
    console.info('load', result.load, 'total', result.total)
    if (Object.keys(result.motion).length > 0) {
      console.table(
        Object.fromEntries(
          Object.entries(result.motion).map(([name, { jumps, ...frames }]) => [name, frames]),
        ),
      )
      for (const [name, { jumps }] of Object.entries(result.motion))
        for (const jump of jumps ?? []) console.info(`${name}:`, JSON.stringify(jump))
    }
    console.table(
      Object.fromEntries(
        Object.entries(result.orbit).map(([variant, runs]) => [
          variant,
          Object.fromEntries(
            ['fps', 'median', 'p95', 'worst'].map((key) => [
              key,
              runs.map((r) => r[key]).join(' / '),
            ]),
          ),
        ]),
      ),
    )
  }
  await browser.close()
  await server.close()
}
