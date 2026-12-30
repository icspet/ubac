/**
 * Painting the slope of a tile off the main thread (constitution V). This file holds both ends:
 * `servePaint` runs in the worker, `paintClient` on the page.
 */
import { forget, recall, remember } from '../recent'
import { type Hole, inHole } from '../unknown/ground'
import { forestTile, treeCover } from '../winter/cover'
import { paintWinter } from '../winter/paint'
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from '../worker-jobs'
import { CLASS_FLOORS } from './classify'
import { type DecodedImage, neighbourTile, type TileId, tileCentreLatitude } from './core'
import type { DemData } from './dem-source'
import { type Neighbour, neighbourOffset } from './interpolate'
import { closeUpSlope, paintSlope } from './paint'
import { CLASS_IN_RED, type Risc, recolourClassTile } from './palette'
import { type ElevationGrid, imageGrid, overscaledGrid } from './point'
import { metersPerPixel } from './slope'

/** Decoded elevation tiles kept, 1 MB each: the tiles of a view share theirs. */
const DECODED_KEPT = 12

export interface PaintJob {
  /** The tile to paint, z13 or finer. */
  tile: TileId
  /** The z13 tile over it, which every elevation here is of or beside. */
  base: TileId
  centre: DemData
  /** Only the neighbours that the tile needs and that exist. */
  around: Partial<Record<Neighbour, DemData>>
  colours?: Risc | undefined
}

/** A side of a tile, towards the neighbour that shares it. */
export type Side = 'north' | 'south' | 'west' | 'east'

/** A tile of the drawn winter map (`winter/paint.ts`), which the same worker paints. */
export interface WinterJob {
  /** The tile to paint, and the elevation image of it and of the side neighbours that exist. */
  winter: TileId
  centre: ArrayBuffer
  sides: Partial<Record<Side, ArrayBuffer>>
  /** Under z13, the slope classes of the tile as the archives hold them: its rock comes from them. */
  classes?: ArrayBuffer | undefined
  /** Under z13, the parts with no data, left clear: the classes are clear there too. */
  holes?: Hole[] | undefined
  /** The forest tile that covers it (`winter/cover.ts`). */
  forest: ArrayBuffer
  /** Over z13, the elevation of the z13 tile over it: the slope of the app is that relief's. */
  base?:
    | { tile: TileId; centre: ArrayBuffer; around: Partial<Record<Neighbour, ArrayBuffer>> }
    | undefined
}

/** The index of the steepest class in the red of a tile painted `CLASS_IN_RED`: from 1. */
const STEEPEST = CLASS_FLOORS.length

export type PaintPort<Out, In> = JobPort<Out, In>
export type PaintRequest = ((PaintJob | WinterJob) & { id: number }) | Cancel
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
    image.catch(() => forget(kept, key, image))
    return image
  }
  const grid = async (tile: TileId, dem: DemData): Promise<ElevationGrid> => {
    const nameOf = ({ z, x, y }: TileId) => `${z}/${x}/${y}`
    if (dem.source !== 'planet-overscaled') return imageGrid(await decoded(nameOf(tile), dem.data))
    return overscaledGrid(await decoded(nameOf(dem.window.parent), dem.parent), dem.window)
  }

  const steepestOf = async (classes: ArrayBuffer) => {
    const { data, width } = await deps.decodeImage(recolourClassTile(classes, CLASS_IN_RED))
    return (x: number, y: number) => data[(y * width + x) * 4] === STEEPEST
  }
  /** The degrees of each pixel of a tile over z13, as the slope view has them. */
  const slopesOf = async (
    tile: TileId,
    { tile: over, centre, around }: NonNullable<WinterJob['base']>,
    read: (name: string, bytes: ArrayBuffer) => Promise<ElevationGrid>,
  ) => {
    const beside = async ([name, bytes]: [string, ArrayBuffer]) => {
      const [dx, dy] = neighbourOffset(name as Neighbour)
      return [name, await read(`${over.z}/${over.x + dx}/${over.y + dy}`, bytes)] as const
    }
    const [ground, ...others] = await Promise.all([
      read(`${over.z}/${over.x}/${over.y}`, centre),
      ...Object.entries(around).map(beside),
    ])
    const cell = metersPerPixel(tileCentreLatitude(over.z, over.y), over.z)
    return closeUpSlope(tile, ground, Object.fromEntries(others), cell)
  }
  const drawWinter = async (job: WinterJob, cancelled: () => boolean) => {
    const { winter, centre, sides, classes, forest, holes = [] } = job
    const { z, x, y } = winter
    // Apart from the tiles of the slope, which are kept by the same names.
    const read = async (name: string, bytes: ArrayBuffer) =>
      imageGrid(await decoded(`winter ${name}`, bytes))
    const over = forestTile(winter)
    const beside = async ([side, bytes]: [string, ArrayBuffer]) => {
      const [dx, dy] = neighbourOffset(side as Side)
      return [side, await read(`${z}/${x + dx}/${y + dy}`, bytes)] as const
    }
    const [ground, steep, wood, slopes, ...others] = await Promise.all([
      read(`${z}/${x}/${y}`, centre),
      classes && steepestOf(classes),
      decoded(`forest ${over.z}/${over.x}/${over.y}`, forest),
      job.base && slopesOf(winter, job.base, read),
      ...Object.entries(sides).map(beside),
    ])
    if (cancelled()) return
    const cover = treeCover(wood, winter, ground.size)
    // As where the forest has no data: the pixel is left clear.
    const trees = (x: number, y: number) =>
      inHole(holes, (x + 0.5) / ground.size, (y + 0.5) / ground.size) ? undefined : cover(x, y)
    const known = { steep, slopes, trees }
    const rgba = paintWinter(winter, ground, Object.fromEntries(others), known)
    return deps.encodePng(rgba, ground.size, ground.size)
  }

  /**
   * Winter tiles are painted one at a time: each reads up to five elevation pictures of 1 MB once
   * decoded, and several are read on the page at once.
   */
  let turn: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>) => {
    const done = turn.then(work)
    // Its own caller gets the failure; the next job does not.
    turn = done.catch(() => {})
    return done
  }

  serveJobs<PaintJob | WinterJob>(port, async (job, cancelled) => {
    if ('winter' in job) {
      return inTurn(async () => (cancelled() ? undefined : drawWinter(job, cancelled)))
    }
    const { tile, base, centre, around, colours } = job
    const beside = async ([name, dem]: [string, DemData]) => {
      const [dx, dy] = neighbourOffset(name as Neighbour)
      const next = neighbourTile(base, dx, dy)
      return [name, next && (await grid(next, dem))] as const
    }
    const [ground, ...others] = await Promise.all([
      grid(base, centre),
      ...Object.entries(around).map(beside),
    ])
    if (cancelled()) return
    const cell = metersPerPixel(tileCentreLatitude(base.z, base.y), base.z)
    const slope = closeUpSlope(tile, ground, Object.fromEntries(others), cell)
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
    const inputs = [job.centre, ...Object.values(job.around)].map(bytesOf)
    return run(job, signal, [...new Set(inputs)])
  }
}
