import { expect, type Page, test } from '@playwright/test'

interface Box {
  cx: number
  w: number
  scaleX: number
}

interface Run {
  target: Box
  samples: Box[]
}

/**
 * Clicks a view and records the highlight once per animation frame until it has held still on
 * the chosen label for five frames. Frames, not wall time, because a busy runner draws few of
 * them and the spring runs on its own clock.
 */
function pickAndSample(page: Page, label: string): Promise<Run> {
  return page.evaluate(async (name) => {
    const highlight = document.querySelector<HTMLElement>('.segmented__highlight')
    const input = [...document.querySelectorAll<HTMLInputElement>('.segmented input')].find(
      (el) => el.closest('label')?.textContent === name,
    )
    if (!highlight || !input) throw new Error(`no highlight or no ${name} radio`)
    const item = input.closest('label') as HTMLLabelElement
    const box = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      const m = new DOMMatrix(getComputedStyle(el).transform)
      return { cx: r.left + r.width / 2, w: r.width, scaleX: m.a }
    }
    const samples: { cx: number; w: number; scaleX: number }[] = []
    input.click()
    const target = box(item)
    await new Promise<void>((resolve) => {
      let still = 0
      const tick = () => {
        const s = box(highlight)
        samples.push(s)
        still = Math.abs(s.cx - target.cx) < 0.5 && s.scaleX === 1 ? still + 1 : 0
        if (still >= 5 || samples.length > 600) resolve()
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    return { target, samples }
  }, label)
}

function expectLanded({ target, samples }: Run) {
  const last = samples.at(-1) as Box
  expect(last.cx).toBeCloseTo(target.cx, 0)
  expect(last.w).toBeCloseTo(target.w, 0)
  expect(last.scaleX).toBe(1)
}

test.describe('view switcher', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('radio', { name: 'Europe' })).toBeChecked()
  })

  test('the highlight springs to the chosen view, squashing on the way', async ({ page }) => {
    const run = await pickAndSample(page, 'Chamonix')
    await expect(page.getByRole('radio', { name: 'Chamonix' })).toBeChecked()

    const { target, samples } = run
    // It travels: the first frame is still well short of Chamonix.
    expect(samples[0]?.cx ?? 0).toBeLessThan(target.cx - 10)
    // Speed squashes it wider than the label it is heading for.
    expect(Math.max(...samples.map((s) => s.scaleX))).toBeGreaterThan(1.05)
    // It lands with a small overshoot past the target, then settles on it.
    expect(Math.max(...samples.map((s) => s.cx))).toBeGreaterThan(target.cx + 2)
    expectLanded(run)
  })

  test('under reduced motion the highlight moves straight to the view', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const run = await pickAndSample(page, 'Chamonix')
    await expect(page.getByRole('radio', { name: 'Chamonix' })).toBeChecked()
    for (const s of run.samples) {
      expect(s.cx).toBeCloseTo(run.target.cx, 0)
      expect(s.scaleX).toBe(1)
    }
    expectLanded(run)
  })

  test('arrow keys move the selection and the highlight follows', async ({ page }) => {
    await page.getByRole('radio', { name: 'Europe' }).focus()
    await page.keyboard.press('ArrowRight')
    const pyrenees = page.getByRole('radio', { name: 'Pyrenees' })
    await expect(pyrenees).toBeChecked()
    await expect(pyrenees).toBeFocused()

    const centre = (selector: string) =>
      page.locator(selector).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return Math.round(r.left + r.width / 2)
      })
    const label = await centre('.segmented__item:has(input[value="pirineus"])')
    await expect.poll(() => centre('.segmented__highlight')).toBe(label)
  })

  test('screen readers still get one radio group named Area', async ({ page }) => {
    await expect(page.getByRole('group', { name: 'Area' })).toMatchAriaSnapshot(`
      - group "Area":
        - radio "Europe" [checked]
        - text: Europe
        - radio "Pyrenees"
        - text: Pyrenees
        - radio "Chamonix"
        - text: Chamonix
    `)
  })
})
