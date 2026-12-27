import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import { tileCentreLatitude } from '../../../packages/map-engine/src/slope/core'
import { matchTerrain, type TerrainFilter } from '../../../packages/map-engine/src/slope/filter'
import { matchFar } from '../../../packages/map-engine/src/slope/filter-far'
import { groundAround, slopeBlock } from '../../../packages/map-engine/src/slope/interpolate'
import { metersPerPixel } from '../../../packages/map-engine/src/slope/slope'
import { decodeTerrariumTile } from '../../../packages/map-engine/src/slope/terrarium'
import { MAPTERHORN_PLANET } from '../../../packages/map-engine/src/sources'
import { decodeImage } from '../../../packages/slope-build/src/image'
import { localArchive } from '../../../packages/slope-build/src/overpaint'
import { readClassPng } from '../../../packages/slope-build/src/png'

/**
 * #331: the far filter (z10 to z12) against the ground it stands for, the z13 pixels under each of
 * its pixels. The classes come from the built archives (UBAC_SLOPE_DIR), the z13 elevation from the
 * build's cache (read only) and z10 to z12 elevation from the planet archive, as the app reads it.
 * The truth is the z13 relief, not the ground, and every tile is read with its neighbours, which the
 * app does not always have. Run with `pnpm validate:filter-far`.
 */
const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')
const SIZE = 512

/** One z10 tile each. */
const BLOCKS = [
  { name: 'Chamonix', z: 10, x: 531, y: 364 },
  { name: 'Vall Fosca', z: 10, x: 514, y: 378 },
]

// No maximum under 30: such a filter is not painted from far out.
const FILTERS: [string, TerrainFilter][] = [
  ['30–45° (default)', { sectors: [], slopeMin: 30, slopeMax: 45 }],
  ['30–35°', { sectors: [], slopeMin: 30, slopeMax: 35 }],
  ['under 30°', { sectors: [], slopeMax: 30 }],
  ['20° and over', { sectors: [], slopeMin: 20 }],
  ['45° and over', { sectors: [], slopeMin: 45 }],
  ['50° and over', { sectors: [], slopeMin: 50 }],
  ['30–45°, N NE NW', { sectors: ['N', 'NE', 'NW'], slopeMin: 30, slopeMax: 45 }],
]

const planet = new PMTiles(MAPTERHORN_PLANET)
const held = new Map<string, Promise<Float32Array | undefined>>()

/** Elevations of a tile: z13 from the build's cache, coarser from the planet. */
function elevationOf(z: number, x: number, y: number) {
  const key = `${z}/${x}/${y}`
  let read = held.get(key)
  if (!read) {
    read = (async () => {
      const bytes =
        z === 13
          ? readFileSync(join(dir, 'cache', `6-${x >> 7}-${y >> 7}`, `13/${x}/${y}.tile`))
          : (await planet.getZxy(z, x, y))?.data
      if (!bytes) return undefined
      const data = bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer
      return decodeTerrariumTile((await decodeImage(data)).data)
    })()
    held.set(key, read)
  }
  return read
}

/** Elevation, slope and aspect of every pixel of a tile, with its side neighbours. */
async function ground(z: number, x: number, y: number) {
  const [centre, north, south, west, east] = await Promise.all(
    [
      [0, 0],
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ].map(([dx, dy]) => elevationOf(z, x + (dx as number), y + (dy as number))),
  )
  if (!centre) throw new Error(`No elevation for ${z}/${x}/${y}`)
  const grid = (values: Float32Array) => ({
    size: SIZE,
    at: (x: number, y: number) => values[y * SIZE + x] as number,
  })
  const around = groundAround(grid(centre), {
    north: north && grid(north),
    south: south && grid(south),
    west: west && grid(west),
    east: east && grid(east),
  })
  const aspect = new Float32Array(SIZE * SIZE)
  const cell = metersPerPixel(tileCentreLatitude(z, y), z)
  const slope = slopeBlock(around, [0, 0, SIZE, SIZE], cell, aspect)
  return { elevation: centre, slope, aspect }
}

/** What the z13 ground under each pixel of one level holds, for the whole block. */
interface Truth {
  side: number
  steepest: Float32Array
  /** One bit per filter: some z13 pixel matches it. */
  matching: Uint8Array
}

const emptyTruth = (side: number): Truth => ({
  side,
  steepest: new Float32Array(side * side),
  matching: new Uint8Array(side * side),
})

function halve({ side, steepest, matching }: Truth): Truth {
  const out = emptyTruth(side / 2)
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const from = y * side + x
      const to = (y >> 1) * out.side + (x >> 1)
      out.steepest[to] = Math.max(out.steepest[to] as number, steepest[from] as number)
      out.matching[to] = (out.matching[to] as number) | (matching[from] as number)
    }
  }
  return out
}

/** The z13 ground of a z10 tile, gathered into its z12 pixels. */
async function truthOf(block: { x: number; y: number }) {
  const truth = emptyTruth(SIZE * 4)
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      const { elevation, slope, aspect } = await ground(13, block.x * 8 + i, block.y * 8 + j)
      for (let p = 0; p < SIZE * SIZE; p++) {
        const px = i * (SIZE / 2) + ((p % SIZE) >> 1)
        const py = j * (SIZE / 2) + (Math.floor(p / SIZE) >> 1)
        const at = py * truth.side + px
        const degrees = slope[p] as number
        if (degrees > (truth.steepest[at] as number)) truth.steepest[at] = degrees
        for (const [bit, [, filter]] of FILTERS.entries()) {
          const is = matchTerrain(filter, elevation[p] as number, degrees, aspect[p] as number)
          if (is === 'match') truth.matching[at] = (truth.matching[at] as number) | (1 << bit)
        }
      }
    }
  }
  return truth
}

interface Count {
  marked: number
  /** Marked pixels that hold ground at or past the maximum. */
  past: number
  /** Marked pixels with no matching ground under them. */
  empty: number
  /** Pixels with matching ground under them. */
  holding: number
  unmarked: number
}

const share = (part: number, of: number) => (of === 0 ? '-' : `${((100 * part) / of).toFixed(2)} %`)

test('the far filter against the z13 ground under it', async () => {
  const counts = new Map<string, Count>()
  for (const block of BLOCKS) {
    const archive = localArchive(join(dir, `slope-6-${block.x >> 4}-${block.y >> 4}.pmtiles`))
    let truth = await truthOf(block)
    held.clear()
    for (const z of [12, 11, 10]) {
      if (z < 12) truth = halve(truth)
      const across = 2 ** (z - 10)
      for (let j = 0; j < across; j++) {
        for (let i = 0; i < across; i++) {
          const [x, y] = [block.x * across + i, block.y * across + j]
          const png = await archive.read(z, x, y)
          if (!png) throw new Error(`No class tile ${z}/${x}/${y}`)
          const { indices } = readClassPng(png)
          const { elevation, slope, aspect } = await ground(z, x, y)
          for (const [bit, [name, filter]] of FILTERS.entries()) {
            const key = `${block.name} ${z} ${name}`
            const c = counts.get(key) ?? {
              marked: 0,
              past: 0,
              empty: 0,
              holding: 0,
              unmarked: 0,
            }
            counts.set(key, c)
            for (let p = 0; p < SIZE * SIZE; p++) {
              const at = (j * SIZE + Math.floor(p / SIZE)) * truth.side + i * SIZE + (p % SIZE)
              const marked =
                matchFar(
                  filter,
                  elevation[p] as number,
                  slope[p] as number,
                  aspect[p] as number,
                  indices[p] as number,
                ) === 'match'
              const holds = ((truth.matching[at] as number) & (1 << bit)) !== 0
              if (holds) c.holding++
              if (holds && !marked) c.unmarked++
              if (!marked) continue
              c.marked++
              const steepest = truth.steepest[at] as number
              if (filter.slopeMax !== undefined && steepest >= filter.slopeMax) c.past++
              if (!holds) c.empty++
            }
          }
        }
      }
    }
    archive.close()
  }

  for (const block of BLOCKS) {
    const lines = [
      `${block.name}, against the filter on the z13 relief`,
      '| Filtre | Zoom | Marcats amb terreny al màxim o més | Compleixen i no es marquen | Marcats sense cap terreny que compleixi |',
      '|---|---|---|---|---|',
    ]
    for (const [name, filter] of FILTERS) {
      for (const z of [10, 11, 12]) {
        const c = counts.get(`${block.name} ${z} ${name}`) as Count
        lines.push(
          `| ${name} | z${z} | ${filter.slopeMax === undefined ? '-' : share(c.past, c.marked)} | ` +
            `${share(c.unmarked, c.holding)} | ${share(c.empty, c.marked)} |`,
        )
      }
    }
    console.log(`\n${lines.join('\n')}\n`)
  }

  // What the rule promises (#331): no marked pixel hides ground at or past a maximum, and no
  // ground of a minimum past the classes is left out.
  for (const [key, c] of counts) {
    const name = key.slice(key.search(/ 1[012] /) + 4)
    const filter = FILTERS.find(([n]) => n === name)?.[1]
    if (!filter) throw new Error(`No filter ${name}`)
    const { slopeMin, slopeMax } = filter
    if (slopeMax !== undefined) expect(c.past, key).toBe(0)
    if ((slopeMin ?? 0) >= 45) expect(c.unmarked, key).toBe(0)
  }
}, 600_000)
