/**
 * What `ubac-slope://` gives the map. Up to z12, the class tiles of the archives. From z13 up, the
 * slope painted from the elevation, where the archives have the ground (spec 005, FR-006, FR-013);
 * if its elevation cannot be read, the class tile over it, marked `coarse` (FR-012).
 */
import type { TileLoader, TileResponse } from '../shared-tiles'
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

  return async (url: string, signal: AbortSignal): Promise<TileResponse> => {
    const tile = parseClassUrl(url)
    const found = await classes.getClassTile(tile, signal)
    // An empty tile, which MapLibre draws as loaded and transparent: no parent shows through.
    if (found.coverage !== 'data') return { data: new Uint8Array() }
    const classTile = new Uint8Array(found.data)
    if (tile.z < SLOPE_BASE_ZOOM) return { data: classTile, coarse: true }
    try {
      return { data: new Uint8Array(await paintTile(tile, signal)) }
    } catch (error) {
      signal.throwIfAborted()
      log(`Cannot paint the slope of ${url} from its elevation, so it shows its classes:`, error)
      return { data: classTile, coarse: true, keep: false }
    }
  }
}

/**
 * The loader as the map asks it, which remembers the tiles that got their classes. Reads made ahead
 * go past it: the map keeps the tile it has, whatever they find.
 */
export function forTheMap(load: TileLoader) {
  const classes = new Set<string>()
  const urlOf = ({ z, x, y }: TileId) => `ubac-slope://${z}/${x}/${y}`
  return {
    load: async (url: string, signal: AbortSignal): Promise<TileResponse> => {
      const tile = await load(url, signal)
      if (tile.coarse) classes.add(url)
      else classes.delete(url)
      return tile
    },
    showsClasses: (tile: TileId) => classes.has(urlOf(tile)),
  }
}
