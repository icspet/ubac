import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DecodedImage } from '@ubac/map-engine/slope'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { expect, test } from 'vitest'
import { classTile, tileCellSize } from '../src/class-tile'
import { decodeImage } from '../src/image'
import { type PmtilesTile, writePmtiles } from '../src/pmtiles-writer'
import { readClassPng, writeClassPng } from '../src/png'

// Two Aneto z13 tiles (4110/3021 and 4111/3021) from the regional archive 6-32-23, with their
// neighbours, as class PNGs in a PMTiles archive, plus one all-flat tile. Reads them back with
// `pmtiles`. Writes the archive to UBAC_PMTILES_OUT (default: the temp folder).
const ARCHIVE = 'https://download.mapterhorn.com/6-32-23.pmtiles'
const out = process.env.UBAC_PMTILES_OUT ?? join(tmpdir(), 'slope-aneto.pmtiles')
const SIZE = 512

test('Aneto class tiles round trip through a PMTiles archive', async () => {
  const dem = new PMTiles(ARCHIVE)
  const cache = new Map<string, Promise<DecodedImage | undefined>>()
  const get = (x: number, y: number) => {
    const key = `${x},${y}`
    if (!cache.has(key))
      cache.set(
        key,
        dem.getZxy(13, x, y).then((r) => (r ? decodeImage(r.data) : undefined)),
      )
    return cache.get(key) as Promise<DecodedImage | undefined>
  }

  const tiles: PmtilesTile[] = []
  const indicesOf = new Map<string, Uint8Array>()
  for (const x of [4110, 4111]) {
    const y = 3021
    const centre = await get(x, y)
    expect(centre).toBeDefined()
    const sides = {
      north: await get(x, y - 1),
      south: await get(x, y + 1),
      west: await get(x - 1, y),
      east: await get(x + 1, y),
    }
    const indices = classTile(centre as DecodedImage, sides, tileCellSize({ z: 13, x, y }))
    indicesOf.set(`${x}/${y}`, indices)
    tiles.push({ z: 13, x, y, data: writeClassPng(indices, SIZE, SIZE) })
  }
  const flat = writeClassPng(new Uint8Array(SIZE * SIZE), SIZE, SIZE)
  tiles.push({ z: 13, x: 4112, y: 3021, data: flat }, { z: 13, x: 4113, y: 3021, data: flat })

  const bytes = writePmtiles(tiles, {
    metadata: { name: 'slope-aneto', attribution: 'Mapterhorn' },
  })
  writeFileSync(out, bytes)

  const file = readFileSync(out)
  const source: Source = {
    getKey: () => out,
    getBytes: async (offset, length): Promise<RangeResponse> => {
      const slice = file.subarray(offset, offset + length)
      return { data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) }
    },
  }
  const archive = new PMTiles(source)
  const header = await archive.getHeader()
  console.log(
    `archive ${bytes.length} bytes -> ${out}; ${header.numAddressedTiles} tiles, ` +
      `${header.numTileEntries} entries, ${header.numTileContents} contents`,
  )
  for (const [key, indices] of indicesOf) {
    const [x, y] = key.split('/').map(Number) as [number, number]
    const got = await archive.getZxy(13, x, y)
    expect(readClassPng(new Uint8Array((got as RangeResponse).data)).indices).toEqual(indices)
  }
  const flatBack = await archive.getZxy(13, 4113, 3021)
  expect(Buffer.from((flatBack as RangeResponse).data).equals(flat)).toBe(true)
  expect(header.numTileContents).toBe(3)
  expect(header.numTileEntries).toBe(3)
  expect(await archive.getMetadata()).toEqual({ name: 'slope-aneto', attribution: 'Mapterhorn' })
}, 120_000)
