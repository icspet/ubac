import type { DecodedImage } from '@ubac/map-engine/slope'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import { classTile, tileCellSize } from '../src/class-tile'
import { decodeImage } from '../src/image'
import { readClassPng, writeClassPng } from '../src/png'
import { reduceTile } from '../src/reduce'

// The four z13 children of Aneto's z12 tile 2055/1510 (z13 x 4110-4111, y 3020-3021), from the
// regional archive 6-32-23, reduced to one z12 class tile. Needs the network.
const ARCHIVE = 'https://download.mapterhorn.com/6-32-23.pmtiles'
const SIZE = 512
const STEEP = 4
type U = Uint8Array | undefined

test('four Aneto z13 class tiles reduce to one z12 tile with the steepest-class share', async () => {
  const dem = new PMTiles(ARCHIVE)
  const get = async (x: number, y: number): Promise<DecodedImage | undefined> => {
    const r = await dem.getZxy(13, x, y)
    return r ? decodeImage(r.data) : undefined
  }
  const children: [U, U, U, U] = [undefined, undefined, undefined, undefined]
  for (const y of [3020, 3021]) {
    for (const x of [4110, 4111]) {
      const centre = await get(x, y)
      expect(centre).toBeDefined()
      const sides = {
        north: await get(x, y - 1),
        south: await get(x, y + 1),
        west: await get(x - 1, y),
        east: await get(x + 1, y),
      }
      children[(y - 3020) * 2 + (x - 4110)] = classTile(
        centre as DecodedImage,
        sides,
        tileCellSize({ z: 13, x, y }),
      )
    }
  }
  const t0 = performance.now()
  const parent = reduceTile(children, SIZE) as Uint8Array
  const ms = performance.now() - t0
  const png = writeClassPng(parent, SIZE, SIZE)
  expect(readClassPng(png).indices).toEqual(parent)

  const share = (a: Uint8Array) => a.filter((v) => v === STEEP).length / a.length
  const childShare = children.reduce((sum, c) => sum + share(c as Uint8Array), 0) / 4
  const parentShare = share(parent)
  // Every 45+ child pixel puts its parent pixel at 45+, and one parent pixel holds 4 children.
  expect(parentShare).toBeGreaterThanOrEqual(childShare)
  expect(parentShare).toBeLessThanOrEqual(4 * childShare)
  console.log(
    `z12 class PNG ${png.length} bytes (${(png.length / 1024).toFixed(1)} KB), reduce ${ms.toFixed(0)} ms\n` +
      `45+ share: children mean ${(100 * childShare).toFixed(2)}%, parent ${(100 * parentShare).toFixed(2)}%, ` +
      `ratio ${(parentShare / childShare).toFixed(2)}`,
  )
}, 120_000)
