import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

test.describe('app shell', () => {
  test('loads the map without script errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Mapa 3D' })).toBeVisible()
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible()
    await page.locator('[data-map-ready]').waitFor()
    expect(errors).toEqual([])
  })

  test('switches zone from the segmented control', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('radio', { name: 'Pirineus' }).check({ force: true })
    await expect(page.getByRole('radio', { name: 'Pirineus' })).toBeChecked()
  })

  test('chrome matches the visual baseline', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    // The map itself depends on remote tiles; compare only the chrome around it.
    await expect(page).toHaveScreenshot('shell.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
