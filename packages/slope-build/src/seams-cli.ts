import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readLayers } from '@ubac/map-engine/mvt-read'
import { decodeTerrariumTile } from '@ubac/map-engine/slope'
import { createCacheReader } from './cache-reader'
import { createCachedArchive } from './cached-archive'
import { tileCellSize } from './class-tile'
import { cacheDirOf } from './dem-reader'
import { createHttp } from './http'
import { readManifest } from './manifest'
import { BASE_ZOOM, baseTilesOf, REGION_ZOOM, TILE_SIZE, tileBbox } from './regions'
import { countSeams, type Edges, edgesOf, type SeamCount, seamStep } from './seams'
import { seamsReport } from './seams-report'
import { type BorderCount, bordersOf, countBorders, walk } from './source-borders'

/** The outline of each elevation model that Mapterhorn joins. Its tiles are kept in the cache. */
const COVERAGE_URL = 'https://download.mapterhorn.com/coverage.pmtiles'
/** One tile of outlines at this zoom says which of 64 base tiles have a border. */
const OUTLINE_ZOOM = BASE_ZOOM - 3

const REPORT = fileURLToPath(
  new URL('../../../specs/001-capa-pendents/costures.md', import.meta.url),
)

/** `pnpm slope:seams [6-X-Y]`: the steps at the borders of the tiles a build has used. */
async function main() {
  const [only] = process.argv.slice(2)
  const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')
  const { regions } = readManifest(dir)
  const names = Object.keys(regions).filter((name) => !only || name === only)
  if (names.length === 0) throw new Error(`No archive${only ? ` ${only}` : ''} in ${dir}`)
  const reader = createCacheReader(cacheDirOf(dir))
  const count: SeamCount = { kinds: {}, seams: [] }

  // Row by row over all the archives, so that the borders between two of them are seen too. Only
  // the edges of a row are kept, not its pixels.
  const rows = new Map<number, Set<number>>()
  for (const name of names) {
    const [, x, y] = name.split('-').map(Number) as [number, number, number]
    const { boxes } = regions[name] as (typeof regions)[string]
    for (const tile of baseTilesOf({ z: REGION_ZOOM, x, y }, boxes)) {
      const row = rows.get(tile.y) ?? new Set<number>()
      row.add(tile.x)
      rows.set(tile.y, row)
    }
  }
  const total = [...rows.values()].reduce((sum, row) => sum + row.size, 0)
  let done = 0
  let above = new Map<number, Edges>()
  let last = Number.NaN
  for (const y of [...rows.keys()].sort((a, b) => a - b)) {
    if (y !== last + 1) above = new Map()
    const here = new Map<number, Edges>()
    for (const x of [...(rows.get(y) as Set<number>)].sort((a, b) => a - b)) {
      const got = await reader.get({ z: BASE_ZOOM, x, y })
      if (got) here.set(x, edgesOf(got))
      if (++done % 2000 === 0) console.log(`${done} of ${total} tiles`)
    }
    const cellSize = tileCellSize({ z: BASE_ZOOM, x: 0, y })
    for (const [x, edges] of here) {
      countSeams(count, { z: BASE_ZOOM, x, y }, edges, { east: here.get(x + 1) }, cellSize)
    }
    for (const [x, edges] of above) {
      const south = here.get(x)
      const tile = { z: BASE_ZOOM, x, y: y - 1 }
      if (south) countSeams(count, tile, { ...edges, inside: [] }, { south }, cellSize)
    }
    above = here
    last = y
  }
  const borders = await atOutlines(rows, reader, cacheDirOf(dir))
  const text = seamsReport(
    count,
    borders,
    names.map((name) => [name, regions[name]?.builtAt ?? '']),
  )
  console.log(text)
  writeFileSync(join(dir, 'seams.json'), JSON.stringify([...count.seams, ...borders.seams]))
  if (!only) writeFileSync(REPORT, text)
}

/** The steps along the outlines of the models, inside the tiles. */
async function atOutlines(
  rows: Map<number, Set<number>>,
  reader: ReturnType<typeof createCacheReader>,
  cacheDir: string,
): Promise<BorderCount> {
  const coverage = createCachedArchive({
    name: 'coverage',
    url: COVERAGE_URL,
    cacheDir,
    http: createHttp(),
  })
  const outlines = async (z: number, x: number, y: number) => {
    const data = await coverage.getZxy(z, x, y)
    return data ? bordersOf(readLayers(new Uint8Array(data)), TILE_SIZE) : []
  }
  const across = 2 ** (BASE_ZOOM - OUTLINE_ZOOM)
  const wide = new Set<string>()
  for (const [y, row] of rows) {
    for (const x of row) wide.add(`${Math.floor(x / across)}/${Math.floor(y / across)}`)
  }
  /** Base tiles an outline goes through. */
  const crossed = new Set<string>()
  for (const at of wide) {
    const [x, y] = at.split('/').map(Number) as [number, number]
    for (const { line } of await outlines(OUTLINE_ZOOM, x, y)) {
      for (const { at: point } of walk(line)) {
        const tx = Math.floor((x + point[0] / TILE_SIZE) * across)
        const ty = Math.floor((y + point[1] / TILE_SIZE) * across)
        if (rows.get(ty)?.has(tx)) crossed.add(`${tx}/${ty}`)
      }
    }
  }
  console.log(`${crossed.size} tiles with the outline of a model`)
  const count: BorderCount = { sources: {}, seams: [] }
  for (const at of crossed) {
    const [x, y] = at.split('/').map(Number) as [number, number]
    const got = await reader.get({ z: BASE_ZOOM, x, y })
    // An enlarged tile has the pixels of the zoom before, which hide a step.
    if (got?.source !== 'regional') continue
    const { west, east, north, south } = tileBbox(BASE_ZOOM, x, y)
    countBorders(
      count,
      decodeTerrariumTile(got.image.data),
      got.image.width,
      await outlines(BASE_ZOOM, x, y),
      seamStep(tileCellSize({ z: BASE_ZOOM, x, y })),
      ([px, py]) => ({
        lon: west + ((east - west) * px) / TILE_SIZE,
        lat: north + ((south - north) * py) / TILE_SIZE,
      }),
    )
  }
  return count
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
