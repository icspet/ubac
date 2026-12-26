/**
 * Painting the slope of a tile off the main thread (constitution V). This file holds both ends:
 * `servePaint` runs in the worker, `paintClient` on the page.
 */
import { recall, remember } from '../recent'
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from '../worker-jobs'
import { type DecodedImage, type TileId, tileCentreLatitude } from './core'
import type { DemData } from './dem-source'
import type { Side } from './interpolate'
import { closeUpSlope, paintSlope } from './paint'
import type { Risc } from './palette'
import { type ElevationGrid, imageGrid, overscaledGrid } from './point'
import { metersPerPixel } from './slope'

/** Decoded elevation tiles kept, 1 MB each: the tiles of a view share theirs. */
const DECODED_KEPT = 10

export interface PaintJob {
  /** The tile to paint, z13 or finer. */
  tile: TileId
  /** The z13 tile over it, which every elevation here is of or beside. */
  base: TileId
  centre: DemData
  /** Only the neighbours that the tile needs and that exist. */
  sides: Partial<Record<Side, DemData>>
  colours?: Risc | undefined
}

export type PaintPort<Out, In> = JobPort<Out, In>
export type PaintRequest = (PaintJob & { id: number }) | Cancel
export type PaintReply = JobReply

export interface PaintDeps {
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  encodePng: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ArrayBuffer>
}

export function servePaint(port: PaintPort<PaintReply, PaintRequest>, deps: PaintDeps): void {
  const kept = new Map<string, Promise<DecodedImage>>()
  const decoded = (key: string, bytes: ArrayBuffer) => {
    const hit = recall(kept, key)
    if (hit) return hit
    const image = deps.decodeImage(bytes)
    remember(kept, key, image, DECODED_KEPT)
    image.catch(() => kept.delete(key))
    return image
  }
  const grid = async (name: string, dem: DemData): Promise<ElevationGrid> => {
    if (dem.source !== 'planet-overscaled') return imageGrid(await decoded(name, dem.data))
    const { x, y, z } = dem.window.parent
    return overscaledGrid(await decoded(`${z}/${x}/${y}`, dem.parent), dem.window)
  }

  serveJobs<PaintJob>(port, async ({ tile, base, centre, sides, colours }, cancelled) => {
    const name = `${base.z}/${base.x}/${base.y}`
    const [ground, ...around] = await Promise.all([
      grid(name, centre),
      ...Object.entries(sides).map(
        async ([side, dem]) => [side, await grid(`${name} ${side}`, dem)] as const,
      ),
    ])
    if (cancelled()) return
    const cell = metersPerPixel(tileCentreLatitude(base.z, base.y), base.z)
    const slope = closeUpSlope(tile, ground, Object.fromEntries(around), cell)
    const size = Math.sqrt(slope.length)
    return deps.encodePng(paintSlope(slope, colours), size, size)
  })
}

export type PaintTile = (job: PaintJob, signal: AbortSignal) => Promise<ArrayBuffer>

export function paintClient(createWorker: () => PaintPort<PaintRequest, PaintReply>): PaintTile {
  const run = workerJobs<PaintJob>(createWorker, {
    cannot: 'Cannot paint the slope',
    failed: 'The slope worker failed',
  })
  const bytesOf = (dem: DemData) => (dem.source === 'planet-overscaled' ? dem.parent : dem.data)
  return (job, signal) => {
    // Each read gives its own copy, so it is handed over.
    const inputs = [job.centre, ...Object.values(job.sides)].map(bytesOf)
    return run(job, signal, [...new Set(inputs)])
  }
}
