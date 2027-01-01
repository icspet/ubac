import type { Page } from '@playwright/test'
import { lowerSheet, SHEET } from './test'

/** The views in the order of the list. A new view is added here and in no other test. */
export const VIEWS = [
  'Relief',
  'Slope',
  'Elevation',
  'Avalanche',
  'Winter',
  'Stations',
  'Aerial',
  'Sun',
  'Filter',
] as const

/** The button of the view picker; its name carries the view that is on. */
export const viewPicker = (page: Page) => page.getByRole('button', { name: /^Map view/ })

export const viewList = (page: Page) => page.getByRole('group', { name: 'Map view' })

export async function pickView(page: Page, label: (typeof VIEWS)[number]) {
  // At its full height the sheet of a phone covers the button.
  if (await page.locator(`${SHEET}[data-at="full"]`).count()) await lowerSheet(page)
  await viewPicker(page).click()
  await viewList(page).getByRole('button', { name: label, exact: true }).click()
}

/**
 * Puts off the 2 s limit on waiting for a view's colours: a slow runner can take longer than that
 * before the test looks at them.
 */
export const stretchRevealLimit = (page: Page) =>
  page.addInitScript(() => {
    const set = window.setTimeout.bind(window)
    window.setTimeout = ((run: TimerHandler, ms?: number, ...rest: unknown[]) =>
      set(run, ms === 2000 ? 60_000 : ms, ...rest)) as typeof window.setTimeout
  })
