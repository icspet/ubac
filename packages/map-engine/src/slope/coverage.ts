import { type ClassSource, SLOPE_BASE_ZOOM, type SlopeCoverage } from './class-source'
import type { TileId } from './core'

const MAX_LATITUDE = 85.0511

/**
 * `covered`: every point checked has a class tile. `outside`: at least one has none, or its read
 * failed, so nothing can be said there (constitution I).
 */
export type ViewCoverage = 'covered' | 'outside'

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
 * Checks whether the class archives cover a set of points (the view centre and its four
 * corners). Each z13 tile is read once per page, since an archive does not change while the page
 * is open, and tiles the layer has already read are not read again. A failed read is not kept:
 * it reads as `outside` this time and is asked again next time.
 */
export function createCoverageChecker(source: Pick<ClassSource, 'getClassTile' | 'onCoverage'>) {
  const known = new Map<string, SlopeCoverage>()
  source.onCoverage(({ tile, coverage }) => {
    if (tile.z === SLOPE_BASE_ZOOM) known.set(key(tile), coverage)
  })

  const coverageOf = async (tile: TileId, signal?: AbortSignal) => {
    const cached = known.get(key(tile))
    if (cached) return cached
    try {
      return (await source.getClassTile(tile, signal)).coverage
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
