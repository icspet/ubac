/**
 * The tiles of `ubac-relief://{z}/{x}/{y}`, which the 3D terrain and the hillshade draw: elevation
 * up to z15 from the finest data there is (spec 005, FR-001 and FR-002). A tile that exists goes
 * through undecoded; a coarser one is resampled in the worker.
 */
import type { TileLoader } from '../shared-tiles'
import type { TileId } from '../slope/core'
import type { ReliefData } from '../slope/dem-source'
import type { Resample } from './resample-worker'

export const RELIEF_TILES = 'ubac-relief://{z}/{x}/{y}'

export interface ReliefLoaderDeps {
  dem: { getReliefData: (tile: TileId, signal?: AbortSignal) => Promise<ReliefData | undefined> }
  resample: Resample
  log: (message: string) => void
}

function tileOf(url: string): TileId {
  const match = /^ubac-relief:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
  if (!match) throw new Error(`Not a relief tile: ${url}`)
  return { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) }
}

/**
 * For `shareTiles`: only resampled tiles are worth keeping there (the ones that pass through are
 * kept where the archives are read), and never one that stands in for a failed read. MapLibre holds
 * that one as loaded, so the finest data is asked for again only once the tile leaves its cache.
 */
export function reliefLoader({ dem, resample, log }: ReliefLoaderDeps): TileLoader {
  return async (url, signal) => {
    const tile = tileOf(url)
    const relief = await dem.getReliefData(tile, signal)
    if (!relief) return { data: null, keep: false }
    const { data, dataZoom, window, failure } = relief
    if (failure) {
      const cause = failure instanceof Error ? failure.message : String(failure)
      log(
        `Cannot read the finest elevation for ${tile.z}/${tile.x}/${tile.y}, ` +
          `showing z${dataZoom}: ${cause}`,
      )
    }
    if (!window) return { data: new Uint8Array(data), keep: false }
    const resampled = new Uint8Array(await resample(data, window, signal))
    return { data: resampled, keep: !failure, coarse: true }
  }
}
