import { expect, test } from '@playwright/test'

// Time from navigation until MapLibre has loaded the style. Tiles are excluded on purpose:
// they depend on the network, not on our code.
const STYLE_READY_BUDGET_MS = 4000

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
