// Screenshots of the running app on the real GPU. See SKILL.md.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const { chromium } = createRequire(resolve('apps/web/package.json'))('@playwright/test')
const [folder, base = 'http://localhost:4173'] = process.argv.slice(2)
if (!folder) throw new Error('Usage: node shots.mjs <folder> [url of the running app]')
mkdirSync(folder, { recursive: true })

const places = {
  europe: '#5.2/46.2/9.5',
  pyrenees: '#11.6/42.62/1.55/-18/62',
  aneto: '#13.2/42.6314/0.6564/20/60',
}
const screens = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true },
  sideways: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true },
}
const jobs = []
for (const screen of ['desktop', 'phone']) {
  for (const place of Object.keys(places)) {
    jobs.push([screen, place, false])
    // The slope layer is hidden this far out.
    if (place !== 'europe') jobs.push([screen, place, true])
  }
}
jobs.push(['sideways', 'aneto', true])

// The full browser in headless mode: the default headless shell draws without the GPU.
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu'] })

async function shoot([screen, place, slope]) {
  const name = `${place}-${screen}${slope ? '-slope' : ''}`
  const page = await browser.newPage(screens[screen])
  page.on('pageerror', (error) => console.error(`${name}: ${error.message}`))
  await page.goto(`${base}/${places[place]}`)
  await page.locator('[data-map-ready]').waitFor()
  // The real button, so the legend shows too.
  if (slope) {
    await page.getByRole('button', { name: /^Map view/ }).click()
    await page.getByRole('button', { name: 'Slope', exact: true }).click()
  }
  const loaded = await page
    .waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 30_000 })
    .then(
      () => true,
      () => false,
    )
  if (!loaded) console.error(`${name}: tiles still loading after 30 s`)
  // Names fade in after the tiles.
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(folder, `${name}.jpg`), type: 'jpeg', quality: 85 })
  await page.close()
  console.log(name)
}

// Three at a time, so the GPU is not the thing being tested.
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await shoot(job)
  }),
)
await browser.close()
