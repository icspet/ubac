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
 * Picks a view and reads the highlight along its move, a sixtieth of a second apart. The move is
 * paused and stepped by its own clock, so that a runner that draws few frames reads the same.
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
      return { cx: r.left + r.width / 2, w: r.width, scaleX: m.a, left: r.left, right: r.right }
    }
    const items = document.querySelectorAll<HTMLElement>('.segmented__item')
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

test.describe('view switcher', () => {
  // A phone has no zone switcher (spec 022).
  test.skip(({ isMobile }) => isMobile, 'computer layout')

  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('radio', { name: 'Europe' })).toBeChecked()
  })

  test('the highlight springs to the chosen view, squashing on the way, inside the switcher', async ({
    page,
  }) => {
    const run = await pickAndSample(page, 'Chamonix')
    await expect(page.getByRole('radio', { name: 'Chamonix' })).toBeChecked()

    const { target, samples } = run
    // It travels: the first frame is still well short of Chamonix.
    expect(samples[0]?.cx ?? 0).toBeLessThan(target.cx - 10)
    // Speed squashes it wider than the label it is heading for.
    expect(Math.max(...samples.map((s) => s.scaleX))).toBeGreaterThan(1.05)
    // It never leaves the switcher, even squashed at full speed on the longest move.
    for (const s of samples) {
      expect(s.left).toBeGreaterThanOrEqual(run.bounds.min - 0.5)
      expect(s.right).toBeLessThanOrEqual(run.bounds.max + 0.5)
    }
    expectLanded(run)
  })

  test('the highlight keeps its own width while it moves, then grows with a spring', async ({
    page,
  }) => {
    const r = await page.evaluate(() => {
      const highlight = document.querySelector<HTMLElement>('.segmented__highlight') as HTMLElement
      const labels = [...document.querySelectorAll<HTMLLabelElement>('.segmented__item')]
      const europe = labels[0] as HTMLLabelElement
      const chamonix = labels[2] as HTMLLabelElement
      const input = chamonix.querySelector('input') as HTMLInputElement
      const fixed = highlight.offsetWidth
      input.click()
      const [move] = highlight.getAnimations()
      move?.pause()
      const widths: number[] = []
      const elementWidths: number[] = []
      for (let i = 1; i <= 4; i++) {
        if (move) move.currentTime = (i * 1000) / 60
        // Divide the speed squash out (x scale 1 + s, y scale 1 - s / 2) to leave the springing width.
        const m = new DOMMatrix(getComputedStyle(highlight).transform)
        widths.push((highlight.offsetWidth * m.a) / (1 + 2 * (1 - m.d)))
        elementWidths.push(highlight.offsetWidth)
      }
      return { fixed, widths, elementWidths, from: europe.offsetWidth, to: chamonix.offsetWidth }
    })
    expect(r.to).not.toBe(r.from)
    // The element is not resized when the click lands.
    for (const w of r.elementWidths) expect(w).toBe(r.fixed)
    // The first step is still near the old label width, far from the new one.
    const gap = Math.abs(r.to - r.from)
    expect(Math.abs((r.widths[0] ?? 0) - r.from)).toBeLessThan(gap / 2)
  })

  test('picking another view mid-flight turns without a jump and keeps the speed', async ({
    page,
  }) => {
    const r = await page.evaluate(() => {
      const highlight = document.querySelector<HTMLElement>('.segmented__highlight') as HTMLElement
      const radio = (name: string) =>
        [...document.querySelectorAll<HTMLInputElement>('.segmented input')].find(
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
      radio('Chamonix').click()
      const before = read(3, 4)
      radio('Europe').click()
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
    // Speed kept: it carries on towards Chamonix for at least one step before it turns.
    const turn = deltas.findIndex((d) => d < 0)
    expect(turn).toBeGreaterThanOrEqual(1)
    expect(deltas[0]).toBeGreaterThan(0)
  })

  // The browser plays a transform animation off the main thread, so a busy map cannot stall it.
  test('hands the whole move to the browser as one transform animation', {
    tag: '@light-map',
  }, async ({ page }) => {
    const r = await page.evaluate(() => {
      const highlight = document.querySelector<HTMLElement>('.segmented__highlight') as HTMLElement
      const input = document.querySelector<HTMLInputElement>('.segmented input[value="chamonix"]')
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

  test('stops highlighting the view once the user moves away, and marks it again on a new pick', async ({
    page,
  }) => {
    await page.locator('[data-map-ready]').waitFor()
    const europe = page.getByRole('radio', { name: 'Europe' })
    await page.locator('canvas.maplibregl-canvas').press('ArrowRight')
    await expect(page.locator('.segmented input:checked')).toHaveCount(0)
    await expect(page.locator('.segmented__highlight')).toBeHidden()
    // Nothing checked: the group is still reached and used from the keyboard.
    await europe.focus()
    await page.keyboard.press('Space')
    await expect(europe).toBeChecked()
    await expect(page.locator('.segmented__highlight')).toBeVisible()
  })

  test('marks no view when a flight is stopped half way, and flies when it is picked again', async ({
    page,
  }) => {
    // Flat ground: the flight is what is tested, and it draws far faster without the live terrain.
    await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) => route.abort())
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const pyrenees = page.getByRole('radio', { name: 'Pyrenees' })
    const zoom = () => page.evaluate(() => window.__ubacMap?.getZoom() ?? 0)
    // A press on the map, as a finger would, stops the flight where it is. It is sent from inside
    // the page, on the first move past zoom 5.5: on a slow runner the flight can end before a
    // click from here arrives. One frame there can also outlast the whole flight, so until the
    // press the page's clock counts at most 50 ms of any pause.
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      const real = performance.now.bind(performance)
      let last = real()
      let shown = last
      performance.now = () => {
        const now = real()
        shown += Math.min(now - last, 50)
        last = now
        return shown
      }
      const press = () => {
        if (map.getZoom() <= 5.5) return
        map.off('move', press)
        performance.now = real
        const at = { bubbles: true, cancelable: true, clientX: 200, clientY: 300, button: 0 }
        map.getCanvas().dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 }))
        map.getCanvas().dispatchEvent(new MouseEvent('mouseup', at))
      }
      map.on('move', press)
    })
    await pyrenees.check({ force: true })
    await expect.poll(zoom).toBeGreaterThan(5.5)
    await expect.poll(() => page.evaluate(() => window.__ubacMap?.isMoving())).toBe(false)
    expect(await zoom()).toBeLessThan(11)
    await expect(page.locator('.segmented input:checked')).toHaveCount(0)
    await pyrenees.check({ force: true })
    await expect.poll(zoom, { timeout: 60_000 }).toBeCloseTo(11.6, 1)
    await expect(pyrenees).toBeChecked()
  })

  test('marks no view on a deep link somewhere else', async ({ page }) => {
    await page.goto('/#10/42.6/1.5')
    await page.locator('[data-map-ready]').waitFor()
    await expect(page.locator('.segmented input:checked')).toHaveCount(0)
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
