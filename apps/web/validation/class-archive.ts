import { homedir } from 'node:os'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'
import { fileSource } from '../../../packages/slope-build/src/fixture'
import { readClassPng } from '../../../packages/slope-build/src/png'

/** Where `pnpm slope:build` leaves its archives. */
export const SLOPE_DIR = process.env.UBAC_SLOPE_DIR ?? join(homedir(), 'ubac-data', 'slope')
/** The zoom of the classes that are compared. */
export const CLASS_ZOOM = 13
const ARCHIVE_ZOOM = 6

/** The tile that holds a point, and where in it, from 0 to 1. */
export function tileOf(lat: number, lon: number) {
  const n = 2 ** CLASS_ZOOM
  const fx = ((lon + 180) / 360) * n
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n
  return { x: Math.floor(fx), y: Math.floor(fy), fx: fx - Math.floor(fx), fy: fy - Math.floor(fy) }
}

/** Reads the built archives. `close` when done. */
export function openClasses() {
  const sources = new Map<string, ReturnType<typeof fileSource>>()
  const archives = new Map<string, PMTiles>()
  const archiveFor = (x: number, y: number) => {
    const shift = CLASS_ZOOM - ARCHIVE_ZOOM
    const name = `slope-${ARCHIVE_ZOOM}-${x >> shift}-${y >> shift}.pmtiles`
    let archive = archives.get(name)
    if (!archive) {
      const source = fileSource(join(SLOPE_DIR, name))
      sources.set(name, source)
      archive = new PMTiles(source)
      archives.set(name, archive)
    }
    return archive
  }
  return {
    /** The class index of each pixel of a tile. */
    async tile(x: number, y: number) {
      const tile = await archiveFor(x, y).getZxy(CLASS_ZOOM, x, y)
      if (!tile) throw new Error(`No class tile ${CLASS_ZOOM}/${x}/${y} in ${SLOPE_DIR}`)
      return readClassPng(new Uint8Array(tile.data))
    },
    close() {
      for (const source of sources.values()) source.close()
    },
  }
}
