import { type ClassSource, SLOPE_BASE_ZOOM, type SlopeCoverage } from './class-source'
import type { TileId } from './core'

const MAX_LATITUDE = 85.0511

/**
 * `covered`: every point checked has a class tile. `outside`: at least one has none, or its read
 * failed, so nothing can be said there (constitution I).
 */
export type ViewCoverage = 'covered' | 'outside'

/** Pixels kept between the top sample row and the horizon, as MapLibre's `getBounds` does. */
const HORIZON_MARGIN = 3
/** Same limits as MapLibre's mercator horizon, so the sky stays above the top row. */
const HORIZON_SOFT = 0.85
const MAX_HORIZON_ANGLE = 89.25

const rad = (deg: number) => (deg * Math.PI) / 180

/**
 * Screen points `[x, y]` to check for slope coverage: the centre, the four corners, the edge
 * midpoints and two more along the top (far) edge, eleven in all. When the sky shows (a high
 * pitch), the top row is the one just under the horizon, like MapLibre's `getBounds`: above it
 * `unproject` returns points behind the camera, which would pass for ground with no slope data.
 * `fovDeg` is the vertical field of view.
 */
export function viewSamplePoints(
  width: number,
  height: number,
  pitchDeg: number,
  fovDeg: number,
): [number, number][] {
  const toCentre = height / 2 / Math.tan(rad(fovDeg) / 2)
  const horizon =
    toCentre *
    Math.min(
      Math.tan(rad(90 - pitchDeg)) * HORIZON_SOFT,
      Math.tan(rad(MAX_HORIZON_ANGLE - pitchDeg)),
    )
  const top = Math.max(0, height / 2 - horizon) + HORIZON_MARGIN
  const middle = (top + height) / 2
  return [
    [width / 2, height / 2],
    [0, top],
    [width / 4, top],
    [width / 2, top],
    [(3 * width) / 4, top],
    [width, top],
    [0, middle],
    [width, middle],
    [0, height],
    [width / 2, height],
    [width, height],
  ]
}

const key = ({ z, x, y }: TileId) => `${z}/${x}/${y}`

/**
 * The z13 tiles under `[lng, lat]` points, without duplicates. Coverage is checked at z13, the
 * level the classes are computed at, at every view zoom: a lower-level tile exists when any of
 * its children does, so checking at the view zoom would show the message at z13 and hide it at
 * z10 for the same gap.
 */
export function coverageTiles(points: readonly (readonly [number, number])[]): TileId[] {
  const n = 2 ** SLOPE_BASE_ZOOM
  const seen = new Map<string, TileId>()
  for (const [lng, lat] of points) {
    const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180
    const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))
    const rad = (clamped * Math.PI) / 180
    const x = Math.min(n - 1, Math.floor(((wrapped + 180) / 360) * n))
    const y = Math.min(
      n - 1,
      Math.max(0, Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)),
    )
    const tile = { z: SLOPE_BASE_ZOOM, x, y }
    seen.set(key(tile), tile)
  }
  return [...seen.values()]
}

/**
 * Checks whether the class archives cover a set of points (the view centre, corners,
 * edge midpoints and top edge). Each z13 tile is read once per page, since an archive does not change while the page
 * is open, and tiles the layer has already read are not read again. Only the PMTiles directories are read,
 * never the tile itself. A failed read is not kept:
 * it reads as `outside` this time and is asked again next time.
 */
export function createCoverageChecker(source: Pick<ClassSource, 'hasClassTile' | 'onCoverage'>) {
  const known = new Map<string, SlopeCoverage>()
  // Tiles the layer failed to read. MapLibre does not retry them, so they stay blank: they read as
  // `outside` until the layer loads them.
  const failed = new Set<string>()
  source.onCoverage(({ tile, coverage }) => {
    if (tile.z !== SLOPE_BASE_ZOOM) return
    if (coverage === 'error') {
      failed.add(key(tile))
      known.delete(key(tile))
    } else {
      failed.delete(key(tile))
      known.set(key(tile), coverage)
    }
  })

  const coverageOf = async (tile: TileId, signal?: AbortSignal) => {
    if (failed.has(key(tile))) return 'cannot-tell'
    const cached = known.get(key(tile))
    if (cached) return cached
    try {
      const found = await source.hasClassTile(tile, signal)
      // The layer may have failed this tile while the lookup was in flight: it is blank, whatever
      // the directory says.
      if (failed.has(key(tile))) return 'cannot-tell'
      known.set(key(tile), found)
      return found
    } catch {
      signal?.throwIfAborted()
      return 'cannot-tell'
    }
  }

  return async function checkCoverage(
    points: readonly (readonly [number, number])[],
    signal?: AbortSignal,
  ): Promise<ViewCoverage> {
    signal?.throwIfAborted()
    const found = await Promise.all(coverageTiles(points).map((t) => coverageOf(t, signal)))
    signal?.throwIfAborted()
    return found.every((c) => c === 'data') ? 'covered' : 'outside'
  }
}

export type CoverageChecker = ReturnType<typeof createCoverageChecker>
