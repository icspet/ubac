import { forget, recall, remember } from '../recent'
import {
  type DecodedImage,
  MAX_LATITUDE,
  neighbourTile,
  type TileId,
  tileCentreLatitude,
} from './core'
import type { DemData } from './dem-source'
import {
  baseWindow,
  groundAround,
  onBase,
  type Side,
  sideOffset,
  sidesFor,
  slopeBetween,
  slopeBlock,
} from './interpolate'
import { type OverscaleWindow, overscaledElevation } from './overscale'
import { metersPerPixel } from './slope'
import { decodeTerrarium } from './terrarium'
import { READOUT_ZOOM, SLOPE_BASE_ZOOM } from './zooms'

const TILE_SIZE = 512
/** Decoded images kept: a tap on a corner needs the tile and two side neighbours. */
const CACHE_SIZE = 6

export { READOUT_ZOOM }

export interface PixelReading {
  /** Metres above sea level at the DEM pixel under the point. */
  elevation: number
  /** Horn slope in degrees over the 3x3 pixels around it, as the class tile is built. */
  slope: number
  /** Bearing the ground falls towards, from the same 3x3. NaN where it has none. */
  aspect: number
}

/** `slope` and `aspect` are null where part of the ground they need did not load. */
export type PointReading = PixelReading | { elevation: number; slope: null; aspect: null }

/** `'failed'` is terrain that did not load; undefined, a place the elevation data does not cover. */
export type PointAnswer = PointReading | 'failed' | undefined

export interface TilePixel {
  tile: TileId
  /** Pixel column and row inside the 512 px tile. */
  px: number
  py: number
}

/** Elevations of a square DEM tile, read one pixel at a time. */
export interface ElevationGrid {
  size: number
  /** Metres at pixel (x, y), both inside the tile. */
  at: (x: number, y: number) => number
}

/** The four side neighbours of a tile. A missing one makes the border repeat the edge pixel. */
export interface SideGrids {
  north?: ElevationGrid | undefined
  south?: ElevationGrid | undefined
  west?: ElevationGrid | undefined
  east?: ElevationGrid | undefined
}

export interface LinkedPoint {
  lat: number
  lng: number
}

/** About a metre. */
const POINT_DECIMALS = 5

/** Latitude and longitude as they are written, in one world and with no "-0.00000". */
export function pointFigures({ lat, lng }: LinkedPoint): [string, string] {
  const fixed = (degrees: number) =>
    (Number(degrees.toFixed(POINT_DECIMALS)) + 0).toFixed(POINT_DECIMALS)
  return [fixed(lat), fixed(((((lng + 180) % 360) + 360) % 360) - 180)]
}

/**
 * The place the written figures name, some metre from the one given. The reader below reads this
 * one, so that a card, its link and the chart of a line agree at the edge of a DEM pixel too.
 */
export function roundPoint(point: LinkedPoint): LinkedPoint {
  const [lat, lng] = pointFigures(point).map(Number) as [number, number]
  return { lat, lng }
}

/** Which DEM pixel a longitude and latitude fall in at a zoom. Undefined beyond Web Mercator. */
export function lngLatToTilePixel(lng: number, lat: number, zoom: number): TilePixel | undefined {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > MAX_LATITUDE) {
    return undefined
  }
  const n = 2 ** zoom
  const rad = (lat * Math.PI) / 180
  const fx = (((((lng + 180) / 360) % 1) + 1) % 1) * n
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  const x = Math.min(n - 1, Math.floor(fx))
  const y = Math.min(n - 1, Math.max(0, Math.floor(fy)))
  const px = Math.min(TILE_SIZE - 1, Math.floor((fx - x) * TILE_SIZE))
  const py = Math.min(TILE_SIZE - 1, Math.floor((fy - y) * TILE_SIZE))
  return { tile: { z: zoom, x, y }, px, py }
}

/**
 * A decoded Terrarium tile as an elevation grid. Each pixel is decoded when read and rounded to
 * Float32, as `decodeTerrariumTile` stores it, so the readout sees the values the build sees.
 */
export function imageGrid({ data, width }: DecodedImage): ElevationGrid {
  return {
    size: width,
    at: (x, y) => {
      const i = (y * width + x) * 4
      return Math.fround(decodeTerrarium(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0))
    },
  }
}

/**
 * The tile that `overscaleTerrarium` would make from a planet parent, as an elevation grid that
 * computes only the pixels read: no full tile, no PNG.
 */
export function overscaledGrid(parent: DecodedImage, win: OverscaleWindow): ElevationGrid {
  const source = imageGrid(parent)
  const clamp = (v: number, size: number) => Math.min(size - 1, Math.max(0, v))
  const parentAt = (px: number, py: number) =>
    source.at(clamp(px, parent.width), clamp(py, parent.height))
  return {
    size: TILE_SIZE,
    at: (i, j) => Math.fround(overscaledElevation(parentAt, win, i, j)),
  }
}

/** Elevation and Horn slope of one pixel. Across the border, see `groundAround`. */
export function readPixel(
  centre: ElevationGrid,
  sides: SideGrids,
  px: number,
  py: number,
  cellSize: number,
): PixelReading {
  const aspect = new Float32Array(1)
  const ground = groundAround(centre, sides)
  const slope = slopeBlock(ground, [px, py, 1, 1], cellSize, aspect)[0] ?? 0
  return { elevation: centre.at(px, py), slope, aspect: aspect[0] ?? Number.NaN }
}

const CLASS_THRESHOLDS = [30, 35, 40, 45]

/**
 * Degrees as the card shows them: rounded to one decimal, but never across a class threshold.
 * A value under 30 that would round to 30.0 shows 29.9, because 30.0 would name a class the
 * map does not paint there. 31.96 still shows 32.0, and values at or above a threshold round
 * normally. With `decimals` 0 the same holds for whole degrees: 34.7 shows 34.
 */
export function formatSlope(degrees: number, decimals: 0 | 1 = 1): string {
  const scale = 10 ** decimals
  let steps = Math.round(degrees * scale)
  for (const threshold of CLASS_THRESHOLDS) {
    if (degrees < threshold && steps >= threshold * scale) steps = threshold * scale - 1
  }
  return (steps / scale).toFixed(decimals)
}

/** The centre of the pixel of zoom `painted` over a point, in pixels of its z13 tile. */
function betweenPixels({ lng, lat }: LinkedPoint, painted: number) {
  const at = lngLatToTilePixel(lng, lat, painted)
  if (!at) return undefined
  const { x0, y0, size } = baseWindow(at.tile)
  return [onBase(x0, size, at.px), onBase(y0, size, at.py)] as const
}

export interface PointReaderDeps {
  /** DEM tiles by where their data comes from: `createDemSource().getDemData`. */
  dem: { getDemData: (tile: TileId, signal?: AbortSignal) => Promise<DemData | undefined> }
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
}

/**
 * Reads elevation and slope at a point from the z13 DEM tile under it and, on its border, the
 * side neighbours, through `dem-source`: the same tiles, maths and neighbours as the class
 * tiles, so the class of the degrees is the class painted there (SC-009). Where the regional
 * archive has no tile, the planet parent stands in and only the 3x3 pixels read are overscaled.
 * No figure is given for what could not be read: see `PointAnswer`. A neighbour that does not exist
 * is not a failure, and the edge pixel repeats there, as in the class tile.
 * Keeps the last few decoded images, so a hovering pointer does not decode on every move.
 * `zoom` is only for the validation tools; the app reads at `READOUT_ZOOM`.
 *
 * `painted` is the zoom of the slope tile over the point. Finer than z13, the slope is the one
 * interpolated at the centre of its pixel, as it is painted. The elevation and the aspect are always
 * those of the z13 pixel.
 */
export function createPointReader(deps: PointReaderDeps, zoom: number = READOUT_ZOOM) {
  const cache = new Map<string, Promise<DecodedImage>>()

  /** One decoded image per key: a planet parent is decoded once for all its z13 tiles. */
  const decoded = (key: string, bytes: ArrayBuffer) => {
    const hit = recall(cache, key)
    if (hit) return hit
    const pending = deps.decodeImage(bytes)
    remember(cache, key, pending, CACHE_SIZE)
    // Failures must not stay cached.
    pending.catch(() => forget(cache, key, pending))
    return pending
  }

  const pendingTiles = new Map<string, Promise<ElevationGrid | undefined>>()

  // The fetch is shared by every read of a tile, so it never takes one read's abort signal:
  // aborting a hover that moved on must not turn the next read of the same tile into no data.
  const load = (tile: TileId): Promise<ElevationGrid | undefined> => {
    const key = `${tile.z}/${tile.x}/${tile.y}`
    const hit = recall(pendingTiles, key)
    if (hit) return hit
    const pending = (async () => {
      const dem = await deps.dem.getDemData(tile)
      if (!dem) return undefined
      if (dem.source !== 'planet-overscaled') return imageGrid(await decoded(key, dem.data))
      const { parent } = dem.window
      const image = await decoded(`${parent.z}/${parent.x}/${parent.y}`, dem.parent)
      return overscaledGrid(image, dem.window)
    })()
    remember(pendingTiles, key, pending, CACHE_SIZE)
    pending.catch(() => forget(pendingTiles, key, pending))
    return pending
  }

  return async function readPoint(
    lng: number,
    lat: number,
    signal?: AbortSignal,
    painted: number = zoom,
  ): Promise<PointAnswer> {
    const place = roundPoint({ lng, lat })
    const at = lngLatToTilePixel(place.lng, place.lat, zoom)
    if (!at) return undefined
    try {
      const centre = await load(at.tile)
      if (!centre || signal?.aborted) return undefined
      // On the border the 3x3 reaches into a side neighbour. Repeating the edge pixel for one that
      // failed would read steep ground as gentle: a plane of 35° as 19°.
      let failed = false
      const fine = painted > zoom && zoom === SLOPE_BASE_ZOOM ? painted : zoom
      const between = fine > zoom ? betweenPixels(place, fine) : undefined
      const [x, y] = between ?? [at.px, at.py]
      const needed = sidesFor(
        Math.min(at.px, Math.floor(x)),
        Math.min(at.py, Math.floor(y)),
        Math.max(at.px, Math.ceil(x)),
        Math.max(at.py, Math.ceil(y)),
      )
      const side = async (name: Side) => {
        if (!needed.includes(name)) return undefined
        const next = neighbourTile(at.tile, ...sideOffset(name))
        if (!next) return undefined
        return load(next).catch(() => {
          failed = true
          return undefined
        })
      }
      const [north, south, west, east] = await Promise.all([
        side('north'),
        side('south'),
        side('west'),
        side('east'),
      ])
      if (signal?.aborted) return undefined
      if (failed) return { elevation: centre.at(at.px, at.py), slope: null, aspect: null }
      const cell = metersPerPixel(tileCentreLatitude(at.tile.z, at.tile.y), at.tile.z)
      const sides = { north, south, west, east }
      const pixel = readPixel(centre, sides, at.px, at.py, cell)
      if (!between) return pixel
      const ground = groundAround(centre, sides)
      const slopeAt = (i: number, j: number) => slopeBlock(ground, [i, j, 1, 1], cell)[0] ?? 0
      return { ...pixel, slope: slopeBetween(slopeAt, centre.size, sides, x, y) }
    } catch {
      return 'failed'
    }
  }
}
