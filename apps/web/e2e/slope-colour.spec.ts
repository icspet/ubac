import { expect, type Page, test } from '@playwright/test'
import { risc } from '@ubac/design-tokens'
import { isMissingSlopeArchive, realErrors } from './known-errors'

declare global {
  interface Window {
    __classLoaded?: string[]
  }
}

// The Aneto z13 tiles of the committed fixture archive (e2e/fixtures/slope).
const ANETO: [number, number] = [0.6563, 42.6314]
const CLASSES = [risc[30], risc[35], risc[40], risc[45]]

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

/** Shows only the slope layer on a flat map, so the pixels are the class colours and nothing else. */
async function isolateSlope(page: Page) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    map.setTerrain(null)
    for (const layer of map.getStyle().layers) {
      map.setLayoutProperty(layer.id, 'visibility', layer.id === 'slope' ? 'visible' : 'none')
    }
    window.__classLoaded = []
    map.on('sourcedata', (e) => {
      if (e.sourceId === 'ubac-slope' && e.tile?.state === 'loaded')
        window.__classLoaded?.push(`${e.tile.tileID.canonical.z}`)
    })
  })
}

async function view(page: Page, zoom: number) {
  await page.evaluate(
    ([c, z]) => {
      const map = window.__ubacMap
      map?.jumpTo({ center: c, zoom: z, pitch: 0, bearing: 0 })
      map?.refreshTiles('ubac-slope')
    },
    [ANETO, zoom] as const,
  )
  await page.waitForFunction(() => (window.__classLoaded?.length ?? 0) > 0, undefined, {
    timeout: 60_000,
  })
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        map?.once('idle', () => resolve())
        map?.triggerRepaint()
      }),
  )
}

/** Pixels of the map canvas that are exactly each token colour, read inside a render frame. */
async function countClassPixels(page: Page, colours: number[][]): Promise<number[]> {
  return page.evaluate(
    (wanted) =>
      new Promise<number[]>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.once('render', () => {
          const canvas = map.getCanvas()
          const copy = document.createElement('canvas')
          copy.width = canvas.width
          copy.height = canvas.height
          const ctx = copy.getContext('2d')
          if (!ctx) throw new Error('no 2d context')
          ctx.drawImage(canvas, 0, 0)
          const { data } = ctx.getImageData(0, 0, copy.width, copy.height)
          const counts = wanted.map(() => 0)
          for (let i = 0; i < data.length; i += 4) {
            wanted.forEach((c, k) => {
              if (
                data[i] === c[0] &&
                data[i + 1] === c[1] &&
                data[i + 2] === c[2] &&
                data[i + 3] === 255
              )
                counts[k] = (counts[k] ?? 0) + 1
            })
          }
          resolve(counts)
        })
        map.triggerRepaint()
      }),
    colours,
  )
}

test.describe('slope colours from the tokens', () => {
  test('tiles are drawn with the risc token colours, from the swapped palette', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isMissingSlopeArchive(msg)) problems.push(msg.text())
    })
    await isolateSlope(page)
    await view(page, 14)
    const counts = await countClassPixels(page, CLASSES.map(rgb))
    // Aneto is steep enough to hold the first three classes in view; the fourth may be tiny.
    for (const count of counts.slice(0, 3)) expect(count).toBeGreaterThan(100)
    expect(realErrors(problems)).toEqual([])
  })

  for (const zoom of [14, 15, 16]) {
    test(`slope classes at z${zoom} match the visual baseline`, async ({ page }) => {
      test.setTimeout(120_000)
      await isolateSlope(page)
      await view(page, zoom)
      // Controls sit over the canvas and are not part of this baseline.
      await page.evaluate(() => {
        const canvas = document.querySelector('canvas.maplibregl-canvas')
        for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
          if (!el.contains(canvas) && !canvas?.contains(el)) el.style.visibility = 'hidden'
        }
      })
      await expect(page.locator('canvas.maplibregl-canvas')).toHaveScreenshot(
        `classes-z${zoom}.png`,
      )
    })
  }
})
