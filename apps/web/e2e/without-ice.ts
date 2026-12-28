import type { Page } from '@playwright/test'

/**
 * No mountain archive, for a test about something else: no crevasse warning, no hatch and no piste
 * colours. Each comes with its own tiles, whenever they arrive.
 */
export const withoutIce = (page: Page) =>
  page.route('**/basemap-data/ubac-muntanya-*', (route) => route.fulfill({ status: 404 }))
