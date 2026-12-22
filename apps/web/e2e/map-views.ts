import type { Page } from '@playwright/test'

/** The button of the view picker; its name carries the view that is on. */
export const viewPicker = (page: Page) => page.getByRole('button', { name: /^Map view/ })

export const viewList = (page: Page) => page.getByRole('group', { name: 'Map view' })

export async function pickView(
  page: Page,
  label: 'Relief' | 'Slope' | 'Elevation' | 'Avalanche',
) {
  await viewPicker(page).click()
  await viewList(page).getByRole('button', { name: label, exact: true }).click()
}
