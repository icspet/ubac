import { expect, keepPicture, test } from './test'

test.use({ map: 'light' })

test('the diagnostics panel opens on ?stats, with its figures, and lets the map be used', async ({
  page,
}) => {
  await page.goto('/?stats#12/42.6314/0.6564/0/45')
  await page.locator('[data-map-ready]').waitFor()
  const panel = page.locator('.ubac-diagnostics')
  for (const text of [/frames\s*\d+ per second/, /maplibre\s*[1-9]/, /Tiles/, /% of \d+/]) {
    await expect(panel).toContainText(text)
  }
  await keepPicture(page, 'diagnostics')
  const covered = await panel.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })
  expect(covered).toBe(false)
})

test('the diagnostics panel does not open by itself', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await expect(page.locator('.ubac-diagnostics')).toHaveCount(0)
})
