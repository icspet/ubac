import { expect, type Page, test } from './test'

test.use({ map: 'heights' })

interface Box {
  cx: number
  w: number
  scaleX: number
  left: number
  right: number
}

interface Run {
  target: Box
  samples: Box[]
  /** Left edge of the first item and right edge of the last. */
  bounds: { min: number; max: number }
}

/**
 * Picks a tab and reads the highlight along its move, a sixtieth of a second apart. The move is
 * paused and stepped by its own clock, so that a runner that draws few frames reads the same.
 */
function pickAndSample(page: Page, label: string): Promise<Run> {
  return page.evaluate(async (name) => {
    const highlight = document.querySelector<HTMLElement>('.sheet-tabs .segmented__highlight')
    const input = [...document.querySelectorAll<HTMLInputElement>('.sheet-tabs input')].find(
      (el) => el.closest('label')?.textContent === name,
    )
    if (!highlight || !input) throw new Error(`no highlight or no ${name} radio`)
    const item = input.closest('label') as HTMLLabelElement
    const box = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      const m = new DOMMatrix(getComputedStyle(el).transform)
      return { cx: r.left + r.width / 2, w: r.width, scaleX: m.a, left: r.left, right: r.right }
    }
    const items = document.querySelectorAll<HTMLElement>('.sheet-tabs .segmented__item')
    const bounds = {
      min: (items[0] as HTMLElement).getBoundingClientRect().left,
      max: (items[items.length - 1] as HTMLElement).getBoundingClientRect().right,
    }
    input.click()
    const target = box(item)
    const samples: ReturnType<typeof box>[] = []
    const [move] = highlight.getAnimations()
    if (move) {
      move.pause()
      const end = Number(move.effect?.getComputedTiming().duration)
      for (let t = 0; t < end; t += 1000 / 60) {
        move.currentTime = t
        samples.push(box(highlight))
      }
      move.finish()
      while (highlight.getAnimations().length > 0) await new Promise(requestAnimationFrame)
    }
    samples.push(box(highlight))
    return { target, samples, bounds }
  }, label)
}

function expectLanded({ target, samples }: Run) {
  const last = samples.at(-1) as Box
  expect(last.cx).toBeCloseTo(target.cx, 0)
  expect(last.w).toBeCloseTo(target.w, 0)
  expect(last.scaleX).toBe(1)
}

// A choice among a few, by the tabs of the panel.
test.describe('segmented control', () => {
  test.skip(({ isMobile }) => isMobile, 'computer layout')

  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('radio', { name: 'Relief' })).toBeChecked()
  })

  test('the highlight springs to the chosen tab, squashing on the way, inside the row', async ({
    page,
  }) => {
    const run = await pickAndSample(page, 'Places')
    await expect(page.getByRole('radio', { name: 'Places' })).toBeChecked()

    const { target, samples } = run
    // It travels: the first frame is still well short of Places.
    expect(samples[0]?.cx ?? 0).toBeLessThan(target.cx - 10)
    // Speed squashes it wider than the label it is heading for.
    expect(Math.max(...samples.map((s) => s.scaleX))).toBeGreaterThan(1.05)
    // It never leaves the row, even squashed at full speed on the longest move.
    for (const s of samples) {
      expect(s.left).toBeGreaterThanOrEqual(run.bounds.min - 0.5)
      expect(s.right).toBeLessThanOrEqual(run.bounds.max + 0.5)
    }
    expectLanded(run)
  })

  test('picking another tab on the way turns without a jump and keeps the speed', async ({
    page,
  }) => {
    const r = await page.evaluate(() => {
      const highlight = document.querySelector<HTMLElement>(
        '.sheet-tabs .segmented__highlight',
      ) as HTMLElement
      const radio = (name: string) =>
        [...document.querySelectorAll<HTMLInputElement>('.sheet-tabs input')].find(
          (el) => el.closest('label')?.textContent === name,
        ) as HTMLInputElement
      const centre = () => {
        const b = highlight.getBoundingClientRect()
        return b.left + b.width / 2
      }
      const STEP = 1000 / 60
      /** Pauses the move under way and reads the highlight at these steps of it. */
      const read = (...steps: number[]) => {
        const [move] = highlight.getAnimations()
        move?.pause()
        return steps.map((step) => {
          if (move) move.currentTime = step * STEP
          return centre()
        })
      }
      radio('Places').click()
      const before = read(3, 4)
      radio('Relief').click()
      // The new move starts from now: one that started in the past would be seen finished.
      const started = Number(highlight.getAnimations()[0]?.currentTime ?? -1)
      const after = read(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)
      return { before, after, started }
    })
    const [a = 0, b = 0] = r.before
    const speed = b - a
    expect(speed).toBeGreaterThan(0)
    expect(r.started).toBeGreaterThanOrEqual(0)
    expect(r.started).toBeLessThan(1000 / 60)
    // The new move starts where the old one was.
    expect(r.after[0]).toBeCloseTo(b, 0)
    const deltas = r.after.slice(1).map((x, i) => x - (r.after[i] as number))
    // No jump: the next step moves no more than the speed it had, plus a pixel.
    expect(Math.abs(deltas[0] ?? 0)).toBeLessThanOrEqual(speed + 1)
    // Speed kept: it carries on towards Places for at least one step before it turns.
    const turn = deltas.findIndex((d) => d < 0)
    expect(turn).toBeGreaterThanOrEqual(1)
    expect(deltas[0]).toBeGreaterThan(0)
  })

  // The browser plays a transform animation off the main thread, so a busy map cannot stall it.
  test('hands the whole move to the browser as one transform animation', {
    tag: '@light-map',
  }, async ({ page }) => {
    const r = await page.evaluate(() => {
      const highlight = document.querySelector<HTMLElement>(
        '.sheet-tabs .segmented__highlight',
      ) as HTMLElement
      const input = document.querySelector<HTMLInputElement>('.sheet-tabs input[value="places"]')
      input?.click()
      return highlight.getAnimations().map((a) => {
        const frames = (a.effect as KeyframeEffect).getKeyframes()
        return {
          ms: Number(a.effect?.getComputedTiming().duration),
          properties: [...new Set(frames.flatMap((f) => Object.keys(f)))].sort(),
        }
      })
    })
    expect(r).toHaveLength(1)
    expect(r[0]?.ms).toBeGreaterThan(200)
    // Only `transform`, beside what every keyframe carries.
    expect(r[0]?.properties).toEqual([
      'composite',
      'computedOffset',
      'easing',
      'offset',
      'transform',
    ])
  })

  test('under reduced motion the highlight moves straight to the tab', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const run = await pickAndSample(page, 'Places')
    await expect(page.getByRole('radio', { name: 'Places' })).toBeChecked()
    for (const s of run.samples) {
      expect(s.cx).toBeCloseTo(run.target.cx, 0)
      expect(s.scaleX).toBe(1)
    }
    expectLanded(run)
  })

  test('arrow keys move the selection and the highlight follows', async ({ page }) => {
    await page.getByRole('radio', { name: 'Relief' }).focus()
    await page.keyboard.press('ArrowRight')
    const line = page.getByRole('radio', { name: 'Line' })
    await expect(line).toBeChecked()
    await expect(line).toBeFocused()

    const centre = (selector: string) =>
      page.locator(selector).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return Math.round(r.left + r.width / 2)
      })
    const label = await centre('.sheet-tabs .segmented__item:has(input[value="line"])')
    await expect.poll(() => centre('.sheet-tabs .segmented__highlight')).toBe(label)
  })

  test('screen readers get one radio group named Panel', async ({ page }) => {
    await expect(page.getByRole('group', { name: 'Panel' })).toMatchAriaSnapshot(`
      - group "Panel":
        - radio "Relief" [checked]
        - text: Relief
        - radio "Line"
        - text: Line
        - radio "Places"
        - text: Places
    `)
  })
})
