import { describe, expect, it } from 'vitest'
import { views } from '../camera'
import { destinationTiles } from './destination'

const size = { width: 1280, height: 750 }
/** The tile that holds a point. */
function tileAt([lng, lat]: readonly [number, number], z: number) {
  const n = 2 ** z
  const rad = (lat * Math.PI) / 180
  const x = Math.floor(((lng + 180) / 360) * n)
  const y = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)
  return `${z}/${x}/${y}`
}
const keys = (tiles: { z: number; x: number; y: number }[]) =>
  tiles.map((t) => `${t.z}/${t.x}/${t.y}`)

describe('destinationTiles', () => {
  it('covers the centre of the view and the ground ahead of a tilted camera', () => {
    const view = views.pirineus
    const tiles = keys(destinationTiles(view, size, 12))
    expect(tiles).toContain(tileAt(view.center, 12))
    expect(new Set(tiles).size).toBe(tiles.length)
    // Bearing -18: ahead is north-north-west of the centre.
    expect(tiles).toContain(tileAt([view.center[0] - 0.04, view.center[1] + 0.1], 12))
    expect(tiles.length).toBeGreaterThan(8)
    expect(tiles.length).toBeLessThan(50)
  })

  it('turns with the bearing', () => {
    const { center } = views.chamonix
    const tiles = keys(destinationTiles(views.chamonix, size, 12))
    // Bearing 160: ahead is south-south-east.
    expect(tiles).toContain(tileAt([center[0] + 0.04, center[1] - 0.09], 12))
  })

  it('takes the screen alone when the camera looks straight down', () => {
    const tiles = destinationTiles(
      { center: [1.5, 42.6], zoom: 12, pitch: 0, bearing: 0 },
      size,
      12,
    )
    // 1280 x 750 pixels over tiles of 512: 4 x 3 at most.
    expect(tiles.length).toBeGreaterThanOrEqual(6)
    expect(tiles.length).toBeLessThanOrEqual(12)
  })
})
