import type { Page } from '@playwright/test'

/**
 * Safari 26 adds noise to what is read from a canvas, here and in the workers: 1 to 3 on one value
 * in seven, as measured on an iPhone on an elevation tile.
 */
function addNoise() {
  const { prototype } = OffscreenCanvasRenderingContext2D
  const read = prototype.getImageData
  prototype.getImageData = function (...args) {
    const image = read.apply(this, args)
    for (let i = 0; i < image.data.length; i++) {
      // Scattered, but the same in every run.
      const dice = Math.imul(i + 1, 2654435761) >>> 16
      if (i % 4 === 3 || dice % 7 !== 0) continue
      image.data[i] = (image.data[i] as number) + (dice & 8 ? 1 : -1) * (1 + (dice % 3))
    }
    return image
  }
}

/** Before the page opens. `noFrames` takes away `VideoFrame`, the way round the noise. */
export async function noisyCanvas(page: Page, { noFrames = false } = {}) {
  const code = `(${addNoise})();${noFrames ? 'delete globalThis.VideoFrame;' : ''}`
  await page.addInitScript(code)
  // An init script does not run in a worker.
  await page.route(/worker[^/]*\.js(\?.*)?$/i, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: `${code}
${await response.text()}`,
    })
  })
}
