/**
 * What `ubac-slope://` gives the map. Up to z12, the class tiles of the archives. From z13 up, the
 * slope painted from the elevation, where the archives have the ground (spec 005, FR-006, FR-013);
 * if its elevation cannot be read, the class tile over it, marked `coarse` (FR-012).
 */
import type { TileResponse } from '../shared-tiles'
import { type ClassSource, parseClassUrl } from './class-source'
import { neighbourTile, type TileId } from './core'
import type { DemData } from './dem-source'
import { baseWindow, type Neighbour, neighbourOffset } from './interpolate'
import { neighboursOfTile } from './paint'
import type { PaintTile } from './paint-worker'
import type { Risc } from './palette'
import { SLOPE_BASE_ZOOM } from './zooms'

export interface SlopeLoaderDeps {
  classes: Pick<ClassSource, 'getClassTile'>
  getDemData: (tile: TileId, signal: AbortSignal) => Promise<DemData | undefined>
  paint: PaintTile
  colours?: Risc | undefined
  log: (message: string, error: unknown) => void
}

export function slopeLoader({ classes, getDemData, paint, colours, log }: SlopeLoaderDeps) {
  const paintTile = async (tile: TileId, signal: AbortSignal) => {
    const base = baseWindow(tile).tile
    // A neighbour that fails rejects: without it, steep ground there would come out gentler.
    const beside = async (name: Neighbour) => {
      const [dx, dy] = neighbourOffset(name)
      const next = neighbourTile(base, dx, dy)
      return [name, next && (await getDemData(next, signal))] as const
    }
    const [centre, ...read] = await Promise.all([
      getDemData(base, signal),
      ...neighboursOfTile(tile).map(beside),
    ])
    if (!centre) throw new Error('There is no elevation where there is slope')
    const around = Object.fromEntries(read.filter(([, dem]) => dem))
    return paint({ tile, base, centre, around, colours }, signal)
  }

  /** The tiles of z13 and finer whose last read gave their classes. */
  const fallbacks = new Set<string>()
  const nameOf = ({ z, x, y }: TileId) => `${z}/${x}/${y}`

  const load = async (url: string, signal: AbortSignal): Promise<TileResponse> => {
    const tile = parseClassUrl(url)
    const found = await classes.getClassTile(tile, signal)
    // An empty tile, which MapLibre draws as loaded and transparent: no parent shows through.
    if (found.coverage !== 'data') return { data: new Uint8Array() }
    const classTile = new Uint8Array(found.data)
    if (tile.z < SLOPE_BASE_ZOOM) return { data: classTile, coarse: true }
    try {
      const painted = await paintTile(tile, signal)
      fallbacks.delete(nameOf(tile))
      return { data: new Uint8Array(painted) }
    } catch (error) {
      signal.throwIfAborted()
      log(`Cannot paint the slope of ${url} from its elevation, so it shows its classes:`, error)
      fallbacks.add(nameOf(tile))
      return { data: classTile, coarse: true, keep: false }
    }
  }
  return { load, showsClasses: (tile: TileId) => fallbacks.has(nameOf(tile)) }
}
