import { expect, test } from './test'

test.use({ map: 'real' })

// Issue #105: light-dark() tokens must follow the dark scheme of .app, not the system's.
for (const scheme of ['light', 'dark'] as const) {
  test(`--ubac-fg is the light grey with the system in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const colour = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--ubac-fg)'
      document.querySelector('.app')?.append(probe)
      const value = getComputedStyle(probe).color
      probe.remove()
      return value
    })
    // --ubac-grafit-50 (#f5f5f2), the dark-scheme side of --ubac-fg.
    expect(colour).toBe('rgb(245, 245, 242)')
  })
}
