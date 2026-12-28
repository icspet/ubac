import type { Page } from '@playwright/test'

/**
 * No mountain archive, for a test about something else: no crevasse warning, no hatch and no piste
 * colours. Each comes with its own tiles, whenever they arrive.
 */
export const withoutIce = (page: Page) =>
  page.route('**/basemap-data/ubac-muntanya-*', (route) => route.fulfill({ status: 404 }))

/**
 * Keeps the ice from the map until the returned function is called: what the mountain archive has
 * not been read yet waits. Call it before the ice is brought into view.
 */
export async function holdIce(page: Page) {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/basemap-data/ubac-muntanya-*', async (route) => {
    await gate
    await route.fallback()
  })
  return release
}
