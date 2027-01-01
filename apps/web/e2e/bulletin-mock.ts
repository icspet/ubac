import { readFileSync } from 'node:fs'
import { expect, type Page, type Route } from '@playwright/test'
import { mockDem } from './mapterhorn-mock'

/**
 * The recorded day of 22 December 2026, trimmed: levels, bounds, aspects, problem types, ids,
 * dates and service names, no bulletin text. The shapes are a few tiles of eaws-regions (CC0).
 * Every request to static.avalanche.report is answered here: tests never touch the network.
 */
const file = (name: string) => readFileSync(new URL(`./fixtures/bulletin/${name}`, import.meta.url))
export const DAY = '2026-12-22'
export const NOW = '2026-12-22T10:00:00+01:00'

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'range' }

export interface BulletinMock {
  /** Answers for the day files by name, in place of the recorded ones. A number is a status. */
  files?: Record<string, unknown>
  now?: string
}

export async function mockBulletin(page: Page, { files = {}, now = NOW }: BulletinMock = {}) {
  await page.clock.setFixedTime(new Date(now))
  await mockDem(page)
  return mockBulletinFiles(page, files)
}

/**
 * The files alone, with no clock of its own. A day that was not recorded is a 404, unless `quiet`:
 * then it answers with no bulletin, so that specs about something else get no error in the console
 * whatever the day of the run (`test.ts`).
 */
export async function mockBulletinFiles(
  page: Page,
  files: Record<string, unknown> = {},
  { quiet = false } = {},
) {
  const asked: string[] = []
  await page.route('https://static.avalanche.report/**', async (route: Route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    asked.push(name)
    if (name === 'eaws-regions.pmtiles') {
      const archive = file(name)
      const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range ?? '')
      if (!range) return route.fulfill({ status: 200, headers: CORS, body: archive })
      const [start, end] = [Number(range[1]), Math.min(Number(range[2]), archive.length - 1)]
      return route.fulfill({
        status: 206,
        headers: { ...CORS, 'content-range': `bytes ${start}-${end}/${archive.length}` },
        body: archive.subarray(start, end + 1),
      })
    }
    const given = files[name]
    if (typeof given === 'number') return route.fulfill({ status: given, headers: CORS })
    if (typeof given === 'string') return route.fulfill({ headers: CORS, body: given })
    if (given !== undefined) return route.fulfill({ headers: CORS, json: given })
    try {
      return await route.fulfill({
        headers: CORS,
        contentType: 'application/json',
        body: file(name),
      })
    } catch {
      if (!quiet) return route.fulfill({ status: 404, headers: CORS })
      const none = name.endsWith('.ratings.json') ? { maxDangerRatings: {} } : { bulletins: [] }
      return route.fulfill({ headers: CORS, json: none })
    }
  })
  return asked
}

export const recordedRatings = () =>
  JSON.parse(file(`${DAY}.ratings.json`).toString()) as {
    maxDangerRatings: Record<string, number>
  }

export const recordedBulletin = (service: string): unknown =>
  JSON.parse(file(`${DAY}-${service}.json`).toString())

/** A point well inside each region, from the shapes. */
export const REGIONS = {
  'ES-CT-RF': [0.824, 42.515],
  'ES-CT-PP': [1.681, 42.439],
  'ES-CT-L-01': [0.79, 42.742],
  'AD-01': [1.681, 42.565],
  'FR-66': [-0.17, 42.918],
  // The recorded tiles have a strip of it, at zoom 5 only.
  'IT-34-VI-01': [11.2, 45.69],
} as const

export type Region = keyof typeof REGIONS

export const HASH = '#8/42.65/0.8'

export const legend = (page: Page) => page.getByRole('region', { name: 'Avalanche legend' })
export const card = (page: Page) => page.getByRole('region', { name: 'Region bulletin' })

/**
 * Puts a region up and to the right of the middle, clear of the legend and the card on any size,
 * and gives its pixel. With a line open, it goes to the map left between its panel and the legend.
 */
const look = (page: Page, region: Region) =>
  page.evaluate(
    ([lng, lat]) => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      const { clientWidth, clientHeight } = map.getContainer()
      const at = { x: clientWidth * 0.65, y: clientHeight * 0.3 }
      const panel = document.querySelector('.track-panel')?.getBoundingClientRect()
      const legend = document.querySelector('.legend, .view-sheet__head')?.getBoundingClientRect()
      if (panel && legend?.width) {
        if (clientWidth > 720) at.x = (legend.right + panel.left) / 2
        else at.y = (panel.bottom + legend.top) / 2
      }
      map.easeTo({
        center: [lng, lat],
        offset: [at.x - clientWidth / 2, at.y - clientHeight / 2],
        duration: 0,
      })
      const { x, y } = map.project([lng, lat])
      return { x, y }
    },
    REGIONS[region] as unknown as [number, number],
  )

/** What the map draws at a region: the layers and the fill colour. */
export async function drawnAt(page: Page, region: Region) {
  const at = await look(page, region)
  return page.evaluate(({ x, y }) => {
    const found = (window.__ubacMap?.queryRenderedFeatures([x, y]) ?? []).filter(
      (f) => f.source === 'ubac-bulletin',
    )
    const fill = found.find((f) => f.layer.id === 'ubac-bulletin-fill')
    return {
      layers: found.map((f) => f.layer.id),
      colour: fill ? String((fill.layer.paint as Record<string, unknown>)['fill-color']) : null,
    }
  }, at)
}

export async function tapRegion(page: Page, region: Region) {
  // A tap before the region is drawn would find nothing there.
  await expect.poll(async () => (await drawnAt(page, region)).layers.length).toBeGreaterThan(0)
  await page.locator('.maplibregl-canvas').click({ position: await look(page, region) })
}
