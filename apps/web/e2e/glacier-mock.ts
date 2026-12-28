import type { Page } from '@playwright/test'
import { tileOf } from '../../../packages/basemap-build/src/fixture'
import { encodePolygons } from '../../../packages/map-engine/src/fixtures/encode-tile'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { serveRanges } from './mapterhorn-mock'

/** An invented glacier outline north of the Aneto, over the committed mountain fixture. */

/** North of Aneto. [lng, lat]. */
export const ON_ICE: [number, number] = [0.6495, 42.6385]
/** The invented outline, round a place: the committed fixture has no glacier areas. */
const outlineRound = ([lng, lat]: [number, number]) => ({
  west: lng - 0.005,
  east: lng + 0.005,
  south: lat - 0.003,
  north: lat + 0.003,
})
/** The outline cut to each tile it touches, at the zooms the map and the card read. */
function glacierTiles(centre: [number, number]) {
  const outline = outlineRound(centre)
  return [11, 12, 13, 14].flatMap((z) => {
    const n = 2 ** z
    const px = (lng: number) => ((lng + 180) / 360) * n
    const py = (lat: number) =>
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n
    const min = tileOf(outline.north, outline.west, z)
    const max = tileOf(outline.south, outline.east, z)
    const tiles = []
    for (let x = min.x; x <= max.x; x++) {
      for (let y = min.y; y <= max.y; y++) {
        const cut = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 4096)
        const [w, e] = [cut(px(outline.west) - x), cut(px(outline.east) - x)]
        const [t, b] = [cut(py(outline.north) - y), cut(py(outline.south) - y)]
        const ring: [number, number][] = [
          [w, t],
          [e, t],
          [e, b],
          [w, b],
        ]
        tiles.push({
          z,
          x,
          y,
          data: encodePolygons('glacier_area', [{ tags: {}, parts: [ring] }]),
        })
      }
    }
    return tiles
  })
}

export async function mockGlacier(page: Page, centre = ON_ICE) {
  const archive = writePmtiles(glacierTiles(centre), { tileType: 'mvt' })
  await page.route('**/basemap-data/ubac-muntanya-pyrenees.pmtiles', (route) =>
    serveRanges(route, archive),
  )
}
