import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TileId } from '@ubac/map-engine/slope'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import { classIndex, classTile, tileCellSize } from '../src/class-tile'
import { decodeImage } from '../src/image'
import { readClassPng, writeClassPng } from '../src/png'

// Aneto, in the Pyrenees: z13 tile 4110/3021 and its 4 side neighbours, all in the regional
// archive 6-32-23. Writes the class PNG to UBAC_TILE_OUT (default: the temp folder).
const ARCHIVE = 'https://download.mapterhorn.com/6-32-23.pmtiles'
const TILE: TileId = { z: 13, x: 4110, y: 3021 }
const out = process.env.UBAC_TILE_OUT ?? join(tmpdir(), 'class-13-4110-3021.png')

test('Aneto z13 and its neighbours to a class PNG', async () => {
  const archive = new PMTiles(ARCHIVE)
  const getTile = async ({ z, x, y }: TileId) => (await archive.getZxy(z, x, y))?.data
  const at = (dx: number, dy: number) => getTile({ ...TILE, x: TILE.x + dx, y: TILE.y + dy })

  const t0 = performance.now()
  const [centre, north, south, west, east] = await Promise.all([
    at(0, 0),
    at(0, -1),
    at(0, 1),
    at(-1, 0),
    at(1, 0),
  ])
  expect(centre).toBeDefined()
  const fetchMs = performance.now() - t0
  const decode = async (b: ArrayBuffer | undefined) => (b ? decodeImage(b) : undefined)

  const t1 = performance.now()
  const image = await decodeImage(centre as ArrayBuffer)
  const sides = {
    north: await decode(north),
    south: await decode(south),
    west: await decode(west),
    east: await decode(east),
  }
  const t2 = performance.now()
  const indices = classTile(image, sides, tileCellSize(TILE))
  const t3 = performance.now()
  const png = writeClassPng(indices, image.width, image.height)
  const t4 = performance.now()
  writeFileSync(out, png)

  const counts = [0, 0, 0, 0, 0]
  for (const i of indices) counts[i] = (counts[i] ?? 0) + 1
  const share = counts.map((n) => `${((100 * n) / indices.length).toFixed(1)}%`).join(' ')
  console.log(
    `class PNG ${png.length} bytes (${(png.length / 1024).toFixed(1)} KB) -> ${out}\n` +
      `fetch 5 tiles ${fetchMs.toFixed(0)} ms, decode 5 WebP ${(t2 - t1).toFixed(0)} ms, ` +
      `classes ${(t3 - t2).toFixed(0)} ms, PNG ${(t4 - t3).toFixed(0)} ms\n` +
      `cell ${tileCellSize(TILE).toFixed(3)} m; share of <30, 30, 35, 40, 45: ${share}`,
  )
  expect(readClassPng(png).indices).toEqual(indices)
  expect(counts.slice(1).every((n) => n > 0)).toBe(true)

  expect(classIndex(0)).toBe(0)
}, 120_000)
