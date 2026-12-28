import { DAY, mockBulletin } from './bulletin-mock'
import { pickView } from './map-views'
import { ON_ICE } from './mapterhorn-mock'
import { expect, frameDrawn, type Locator, type Page, test } from './test'
import { holdIce } from './without-ice'

test.use({ map: 'real' })

// The crevasse warning comes with the tiles, whenever they arrive: it may not move a control, hide
// a link or be cut without saying so (spec 002, FR-023; constitution I).

/** Off any glacier, far enough that no tile of the ice is read before it is asked for. */
const OFF_ICE = '/#11/42.3/1.4/0/0'
const TOMORROW = { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } }
const LINE =
  '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.51" lon="0.82"/>' +
  '<trkpt lat="42.54" lon="0.86"/></trkseg></trk></gpx>'

interface Size {
  width: number
  height: number
  line?: boolean
}
const SIZES: Size[] = [
  { width: 844, height: 390 },
  { width: 568, height: 320 },
  { width: 390, height: 844 },
  { width: 390, height: 844, line: true },
]

/** The legend of whichever view is on. */
const legend = (page: Page) => page.locator('.legend')

const moveToIce = (page: Page) =>
  page.evaluate((at) => window.__ubacMap?.jumpTo({ center: at, zoom: 12 }), ON_ICE)

const warning = (page: Page) => legend(page).getByText(/^Glacier/)
const more = (page: Page) => legend(page).getByText('More below')

/** Where each control is, once the legend's way in is over. */
async function boxes(page: Page, controls: Locator[]) {
  await legend(page).evaluate((box) =>
    Promise.allSettled(box.getAnimations({ subtree: true }).map((a) => a.finished)),
  )
  await frameDrawn(page)
  return Promise.all(controls.map((control) => control.boundingBox()))
}

/** Opens `view` off the ice, with the archive's next reads held. */
async function openView(page: Page, view: 'Slope' | 'Avalanche', line?: boolean) {
  await page.goto(OFF_ICE)
  await page.locator('[data-map-ready]').waitFor()
  await pickView(page, view)
  if (line) {
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(LINE),
    })
    await expect(page.locator('.track-panel')).toBeVisible()
  }
  const release = await holdIce(page)
  await moveToIce(page)
  return release
}

for (const view of ['Slope', 'Avalanche'] as const) {
  for (const { width, height, line } of SIZES) {
    const size = `${width}x${height}${line ? ' with a line' : ''}`
    test(`the warning arrives without moving a control of ${view} at ${size}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile !== width < 1000, 'one project per size')
      // A small phone held sideways has no room for the Avalanche figures and the warning at once:
      // the whole legend scrolls there, as before. Where its controls go is a choice still to make.
      test.fixme(view === 'Avalanche' && width === 568, 'the legend is full without the warning')
      await page.setViewportSize({ width, height })
      await mockBulletin(page, { files: { ...TOMORROW } })
      const release = await openView(page, view, line)
      const controls =
        view === 'Slope'
          ? [
              legend(page).getByRole('button', { name: 'Slope details' }),
              legend(page).getByRole('link', { name: 'Avalanche bulletins' }),
            ]
          : [
              legend(page).getByRole('radio', { name: 'Today' }),
              legend(page).getByRole('radio', { name: 'Tomorrow' }),
              legend(page).getByRole('link', { name: 'Official bulletins' }),
            ]
      await expect(controls[0]!).toBeVisible()
      await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
      await expect(warning(page)).toHaveCount(0)
      const before = await boxes(page, controls)
      release()
      await expect(warning(page)).toHaveCount(1, { timeout: 60_000 })
      expect(await boxes(page, controls)).toEqual(before)
      await page.screenshot({
        path: test.info().outputPath(`${view}-${size.replaceAll(' ', '-')}.png`),
      })
    })
  }
}

test('a warning with no room says that it goes on, and can be read to its end', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone held sideways')
  await page.setViewportSize({ width: 568, height: 320 })
  const release = await openView(page, 'Slope')
  release()
  await expect(warning(page)).toBeVisible({ timeout: 60_000 })
  const box = legend(page).locator('.legend__scroll')
  await expect(more(page)).toBeInViewport({ ratio: 1 })
  // A keyboard reaches what scrolls.
  await expect(box).toHaveAttribute('tabindex', '0')
  await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(more(page)).toHaveCount(0)
})

test('a warning that fits says nothing more', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a desktop has the room')
  const release = await openView(page, 'Slope')
  release()
  await expect(warning(page)).toBeVisible({ timeout: 60_000 })
  await frameDrawn(page)
  await expect(more(page)).toHaveCount(0)
  await expect(legend(page).locator('.legend__scroll')).not.toHaveAttribute('tabindex')
})

// The legend says most in the afternoon of the day of the bulletin.
test('the official bulletins are in sight near ice in the afternoon at 844x390', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone held sideways')
  await page.setViewportSize({ width: 844, height: 390 })
  await mockBulletin(page, { files: { ...TOMORROW }, now: `${DAY}T18:30:00+01:00` })
  const release = await openView(page, 'Avalanche')
  release()
  await expect(warning(page)).toHaveCount(1, { timeout: 60_000 })
  await expect(legend(page).getByRole('status')).toContainText('may have expired')
  const link = legend(page).getByRole('link', { name: 'Official bulletins' })
  await expect(link).toBeInViewport({ ratio: 1 })
  // Not cut by the box that scrolls, nor under anything.
  await link.click({ trial: true })
  await page.screenshot({ path: test.info().outputPath('bulletins-844x390.png') })
})
