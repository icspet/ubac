/**
 * The terrain filter on the map (spec 003): a raster source painted in a worker with WebGL2.
 * Loaded the first time the filter view is picked.
 *
 * Under z13, from zoom 10, a tile is painted from the steepest class under each pixel and the
 * elevation of its own zoom, as an estimate (`slope/filter-far.ts`), except under a maximum below
 * 30 degrees (`filterMinZoom`). From z13 it is painted from the z13 elevation. Tiles are painted up
 * to zoom 15, as the slope colours are, and the map stretches them past that. Finer than z13 they
 * are painted between the z13 pixels, and the map keeps the coarser tile until the finer one is
 * ready.
 *
 * Only the elevation of tiles in view is read, and a tile waits for its neighbours among them. One
 * out of view that is not in memory is left out, so the edge pixel repeats (under a slope maximum
 * that edge is left unmarked), and the tiles are painted again when it arrives.
 */
import {
  addProtocol,
  type Map as MapLibreMap,
  type RasterTileSource,
  removeProtocol,
} from 'maplibre-gl'
import { mapWorker } from '../map-worker'
import type { ClassTile } from '../slope/class-source'
import { neighbourTile, type TileId, tileCentreLatitude } from '../slope/core'
import type { DemData, OverscaleWindow } from '../slope/dem-source'
import type { TerrainFilter } from '../slope/filter'
import {
  FILTER_LAYER,
  type FilterTiles,
  type FilterView,
  filterMinZoom,
} from '../slope/filter-controls'
import { FINE_SIZE, type FilterUniforms, filterUniforms, MARK } from '../slope/filter-shader'
import {
  type BaseWindow,
  baseWindow,
  type Neighbour,
  neighbourOffset,
  neighboursFor,
} from '../slope/interpolate'
import { neighboursOfTile } from '../slope/paint'
import { metersPerPixel } from '../slope/slope'
import { SLOPE_BASE_ZOOM, SLOPE_FINEST_ZOOM, SLOPE_MIN_ZOOM } from '../slope/zooms'
import type { Hole } from '../unknown/ground'
import { SLOPE_LAYER } from './slope-layer'

const SIZE = 512
/** Neighbours arrive in bursts: one repaint for those close together. */
const REPAINT_DELAY_MS = 150
/**
 * A new context this many times when it is lost, then the filter is given up. A phone loses one
 * now and then when the app is put away, so losses far apart do not add up.
 */
const RESTARTS = 2
const RESTARTS_FORGOTTEN_MS = 60_000

export interface TileInput {
  /** Names the elevation texture. */
  key: string
  /** Left out when the worker has painted with it: see `missing`. */
  data?: ArrayBuffer | undefined
  /** Set when `data` is a coarser tile: the part that stands in for this one. */
  window?: OverscaleWindow | undefined
  /** Of a class tile: the parts with no data, where nothing is painted. */
  holes?: Hole[] | undefined
}

export type FilterRequest =
  | {
      type: 'paint'
      id: number
      /** The z13 tile over the one painted; under z13, the painted tile itself. */
      centre: TileInput
      /** Its class tile, under z13 only. */
      classes?: TileInput | undefined
      /** The neighbours of `centre` that the painted tile needs and that are in memory. */
      around: Partial<Record<Neighbour, TileInput>>
      uniforms: FilterUniforms
      /** As in `PaintJob` of `slope/filter-painter.ts`. */
      window: [number, number, number]
      scale: number
    }
  /**
   * Makes the shaders ready. A graphics card can take tenths of a second to compile them, and the
   * map stands still meanwhile: better when the view is opened than with the first tile of a flight.
   */
  | { type: 'prepare' }
  /** For tests: the context is lost, as a busy phone can lose it. */
  | { type: 'lose' }

export type FilterReply =
  | { type: 'painted'; id: number; bitmap: ImageBitmap; matched: boolean }
  | { type: 'failed'; id: number; error: string }
  /** Its textures were dropped to make room: the elevation is needed again. */
  | { type: 'missing'; id: number; keys: string[] }
  | { type: 'unsupported' }
  | { type: 'lost' }

export interface FilterWorker {
  postMessage: (request: FilterRequest, transfer: Transferable[]) => void
  onmessage: ((event: { data: FilterReply }) => void) | null
  onerror: ((event: unknown) => void) | null
  terminate: () => void
}

/** What the layer reads. `filterData()` of `protocols.ts` is the app's. */
export interface FilterData {
  getDem: (tile: TileId, signal: AbortSignal) => Promise<DemData | undefined>
  /** Only what is in memory. */
  peekDem: (tile: TileId) => DemData | undefined
  onDemRead: (listener: () => void) => () => void
  coverage: (tile: TileId, signal: AbortSignal) => Promise<'data' | 'no-data'>
  /** The slope classes of a tile under z13. Rejects when they cannot be read. */
  getClasses: (tile: TileId, signal: AbortSignal) => Promise<ClassTile>
  /** The parts of a tile under z13 with no data, which its classes do not show. */
  holes: (tile: TileId, signal: AbortSignal) => Promise<Hole[]>
}

export interface FilterLayerOptions {
  data: FilterData
  filter: TerrainFilter
  onView: (view: FilterView) => void
  createWorker?: () => FilterWorker
  protocols?: { add: typeof addProtocol; remove: typeof removeProtocol }
}

type State = keyof FilterTiles
interface Entry {
  state: State
  /** Neighbours that were not in memory when it was painted. */
  missing: TileId[]
}

const input = (tile: TileId, dem: DemData): TileInput => {
  const key = `${tile.z}/${tile.x}/${tile.y}/${dem.source}`
  return dem.source === 'planet-overscaled'
    ? { key, data: dem.parent, window: dem.window }
    : { key, data: dem.data }
}

const nameOf = ({ z, x, y }: TileId) => `${z}/${x}/${y}`

/** Whether a tile is painted from its classes, as an estimate. */
const isFar = (tile: TileId) => tile.z < SLOPE_BASE_ZOOM

/** The tile `levels` zooms over one, or itself. */
const above = ({ z, x, y }: TileId, levels: number): TileId => ({
  z: z - levels,
  x: x >> levels,
  y: y >> levels,
})

/** The elevation a tile is painted from: that of z13, or its own under it. */
const windowOf = (tile: TileId): BaseWindow =>
  isFar(tile) ? { tile, x0: 0, y0: 0, size: SIZE } : baseWindow(tile)

interface Painted {
  bitmap: ImageBitmap
  matched: boolean
}

export function createFilterLayer(map: MapLibreMap, options: FilterLayerOptions) {
  const { data, onView } = options
  const protocols = options.protocols ?? { add: addProtocol, remove: removeProtocol }
  const createWorker = options.createWorker ?? (() => mapWorker<FilterWorker>('filter'))

  let filter = options.filter
  let revision = 0
  let restarts = 0
  let lostAt = 0
  let unavailable = false
  let destroyed = false
  let nextId = 0
  let said = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Tiles being read or painted. */
  let busy = 0
  /** The worker has answered: its script arrived. */
  let heard = false
  const entries = new Map<string, Entry>()
  /**
   * The tiles whose picture is painted from far out. A change of the filter does not clear them: the
   * map keeps the old picture until the new one, and what is said of it would go and come back.
   */
  const farPictures = new Set<string>()
  const waiting = new Map<
    number,
    {
      resolve: (reply: Painted | { missing: string[] }) => void
      reject: (e: Error) => void
    }
  >()
  let worker: FilterWorker | undefined
  /** The elevation textures the worker has painted with, by tile: not copied to it again. */
  const textures = new Map<string, string>()
  const known = (tile: TileId): TileInput | undefined => {
    const key = textures.get(nameOf(tile))
    return key === undefined ? undefined : { key }
  }

  const url = () => `${FILTER_LAYER}://${revision}/{z}/{x}/{y}`
  const source = () => map.getSource(FILTER_LAYER) as RasterTileSource | undefined

  /**
   * The tiles under the view, and those of them near enough to be painted. Kept until the map moves
   * or comes to rest: each tile of a repaint asks twice, and with the terrain it takes the map up to
   * a millisecond to say.
   */
  let looked: ReturnType<typeof lookAtView> | undefined
  const inView = () => {
    looked ??= lookAtView()
    return looked
  }
  const lookAgain = () => {
    looked = undefined
  }
  const lookAtView = () => {
    // With the terrain, as the map asks for them: without it a tilted view looks near all over.
    // MapLibre reads `terrain` and does not type it; the tilted e2e test holds it to that.
    const covering = map.coveringTiles({
      tileSize: SIZE,
      maxzoom: SLOPE_FINEST_ZOOM,
      roundZoom: true,
      terrain: map.terrain ?? undefined,
    } as Parameters<MapLibreMap['coveringTiles']>[0])
    const min = filterMinZoom(filter)
    const near = covering.map((tile) => tile.canonical).filter((tile) => tile.z >= min)
    return { covering, near }
  }

  /**
   * Whether what the map draws where a tile goes is painted from far out: the tile itself, or,
   * while it has no picture (loading or failed), what MapLibre draws there in its place. That is
   * the nearest painted tile over it, or the finer ones painted within it.
   */
  const drawnFromFar = (tile: TileId) => {
    if (farPictures.has(nameOf(tile))) return true
    const painted = (entry: Entry | undefined) =>
      entry?.state === 'matched' || entry?.state === 'unmatched'
    for (let levels = 0; tile.z - levels >= SLOPE_MIN_ZOOM; levels++) {
      const at = above(tile, levels)
      const entry = entries.get(nameOf(at))
      if (painted(entry)) return isFar(at)
      // With no data the tile is drawn, and empty.
      if (levels === 0 && entry?.state === 'noData') return false
    }
    return [...entries].some(([name, entry]) => {
      const [z, x, y] = name.split('/').map(Number) as [number, number, number]
      const under = { z, x, y }
      if (z <= tile.z || !isFar(under) || !painted(entry)) return false
      return nameOf(above(under, z - tile.z)) === nameOf(tile)
    })
  }

  /** What the panel says of the view, told only when it changes. */
  const tell = (idle = false) => {
    if (destroyed) return
    let view: FilterView = { unavailable: true, ...(heard ? {} : { notLoaded: true }) }
    if (!unavailable) {
      const { covering, near } = inView()
      const shown = near.flatMap((t) => entries.get(nameOf(t)) ?? [])
      const tiles: FilterTiles = { loading: 0, noData: 0, failed: 0, matched: 0, unmatched: 0 }
      for (const entry of shown) tiles[entry.state] += 1
      // Nothing is said of ground that has not been read. Once the map rests it will not ask for
      // the tiles still missing, so nothing is loading and there is nothing to claim either.
      if (shown.length < near.length) {
        if (!idle) tiles.loading = Math.max(tiles.loading, 1)
        else {
          tiles.unmatched = 0
          if (tiles.matched + tiles.failed === 0) tiles.noData = 0
        }
      }
      view = {
        tiles,
        distant: near.length < covering.length,
        ...(near.some(drawnFromFar) && { estimate: true }),
      }
    }
    const next = JSON.stringify(view)
    if (next === said) return
    said = next
    onView(view)
  }

  /** Once for the tiles that change together. */
  let telling = false
  const tellSoon = () => {
    if (telling) return
    telling = true
    queueMicrotask(() => {
      telling = false
      tell()
    })
  }

  const reload = () => {
    revision += 1
    // What is missing is found again by the new painting.
    for (const entry of entries.values()) entry.missing = []
    source()?.setTiles([url()])
  }

  const onIdle = () => {
    // The terrain that arrived since the move may have brought other tiles into view.
    lookAgain()
    tell(true)
  }
  const onMoveEnd = () => {
    lookAgain()
    tell()
  }

  const giveUp = () => {
    unavailable = true
    // Nothing at all is painted, rather than some tiles: that would read as no match.
    if (map.getLayer(FILTER_LAYER)) map.setLayoutProperty(FILTER_LAYER, 'visibility', 'none')
    stop()
    tell()
  }

  const stop = () => {
    worker?.terminate()
    worker = undefined
    textures.clear()
    for (const { reject } of waiting.values()) reject(new Error('The filter worker stopped'))
    waiting.clear()
  }

  const restart = () => {
    if (Date.now() - lostAt > RESTARTS_FORGOTTEN_MS) restarts = 0
    lostAt = Date.now()
    if (restarts >= RESTARTS) return giveUp()
    restarts += 1
    stop()
    start()
    reload()
  }

  const start = () => {
    heard = false
    worker = createWorker()
    worker.onmessage = ({ data: reply }) => {
      heard = true
      if (reply.type === 'unsupported') return giveUp()
      if (reply.type === 'lost') return restart()
      const job = waiting.get(reply.id)
      waiting.delete(reply.id)
      if (reply.type === 'failed') job?.reject(new Error(reply.error))
      else if (reply.type === 'missing') job?.resolve({ missing: reply.keys })
      else if (job) job.resolve(reply)
      else reply.bitmap.close()
    }
    worker.onerror = (event) => {
      console.error('The filter worker failed:', event)
      restart()
    }
    worker.postMessage({ type: 'prepare' }, [])
  }

  const paint = async (params: { url: string }, abort: AbortController) => {
    const match = /:\/\/\d+\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url)
    if (!match) throw new Error(`Not a filter tile: ${params.url}`)
    const tile = { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) }
    const key = nameOf(tile)
    const { signal } = abort
    // Too far for this filter: nothing is read or painted, and nothing is said of the tile.
    if (tile.z < filterMinZoom(filter)) return { data: new ArrayBuffer(0) }
    busy += 1
    try {
      // A change while it was painted does not abort the request, and the replies come back in any
      // order: what is returned late is painted again, or the old filter would stay on the map.
      for (;;) {
        const asked = revision
        try {
          const result = await attempt(tile, key, asked, signal)
          if (asked === revision) return result
          if (!(result.data instanceof ArrayBuffer)) result.data.close()
        } catch (error) {
          if (signal.aborted || unavailable || destroyed || asked === revision) throw error
        }
      }
    } finally {
      busy -= 1
    }
  }

  const attempt = async (tile: TileId, key: string, asked: number, signal: AbortSignal) => {
    const record = (state: State, missing: TileId[] = []) => {
      if (asked !== revision) return
      entries.set(key, { state, missing })
      if (state !== 'loading') {
        if (isFar(tile) && (state === 'matched' || state === 'unmatched')) farPictures.add(key)
        else farPictures.delete(key)
      }
      tellSoon()
    }
    // A repaint keeps what is said of the tile until the new answer.
    if (!entries.has(key)) record('loading')
    try {
      const far = isFar(tile)
      const { tile: base, x0, y0, size } = windowOf(tile)
      // The coverage is the slope archives' (FR-013), as for the slope colours. Under z13 their
      // classes are read too: with none, the coarse slope is never painted on its own.
      const classes = far ? await classesOf(tile, signal) : undefined
      const covered = far ? classes !== undefined : (await data.coverage(base, signal)) === 'data'
      let centre = covered ? known(base) : undefined
      if (covered && !centre) {
        const dem = await data.getDem(base, signal)
        centre = dem && input(base, dem)
      }
      signal.throwIfAborted()
      if (!centre) {
        record('noData')
        return { data: new ArrayBuffer(0) }
      }
      const missing: TileId[] = []
      // A neighbour in view is being read for its own painting: waiting for it downloads nothing
      // more, and spares the edge between them from being left unmarked until a repaint.
      const coming = new Set(inView().near.map((t) => nameOf(windowOf(t).tile)))
      const beside = async (name: Neighbour) => {
        const [dx, dy] = neighbourOffset(name)
        const next = neighbourTile(base, dx, dy)
        if (!next) return undefined
        const sent = known(next)
        if (sent) return [name, next, sent] as const
        let held = data.peekDem(next)
        if (!held && coming.has(nameOf(next))) {
          // A read that fails is said by that tile's own painting; here it is a missing side.
          held = await data.getDem(next, signal).catch(() => undefined)
        }
        if (held) return [name, next, input(next, held)] as const
        missing.push(next)
        return undefined
      }
      const sides = far ? neighboursFor(0, 0, SIZE - 1, SIZE - 1) : neighboursOfTile(tile)
      const found = (await Promise.all(sides.map(beside))).filter((one) => one !== undefined)
      signal.throwIfAborted()
      const cell = metersPerPixel(tileCentreLatitude(base.z, base.y), base.z)
      const painted = await new Promise<Painted | { missing: string[] }>((resolve, reject) => {
        if (!worker) return reject(new Error('The filter worker stopped'))
        const id = ++nextId
        waiting.set(id, { resolve, reject })
        const around = Object.fromEntries(found.map(([name, , sent]) => [name, sent]))
        const sent = [centre, classes, ...Object.values(around)]
        const transfer = sent.flatMap((input) => input?.data ?? [])
        worker.postMessage(
          {
            type: 'paint',
            id,
            centre,
            classes,
            around,
            uniforms: filterUniforms(filter, cell, tile.z > base.z, far),
            window: [x0, y0, size],
            scale: (tile.z > base.z ? FINE_SIZE : MARK.size) / size,
          },
          transfer,
        )
      })
      if ('missing' in painted) {
        for (const [name, key] of textures) if (painted.missing.includes(key)) textures.delete(name)
        signal.throwIfAborted()
        return attempt(tile, key, asked, signal)
      }
      if (signal.aborted) painted.bitmap.close()
      signal.throwIfAborted()
      textures.set(nameOf(base), centre.key)
      if (classes) textures.set(classes.key, classes.key)
      for (const [, next, sent] of found) textures.set(nameOf(next), sent.key)
      record(painted.matched ? 'matched' : 'unmatched', missing)
      // A neighbour may have arrived while this was painted.
      if (missing.length > 0) schedule()
      return { data: painted.bitmap }
    } catch (error) {
      if (signal.aborted) {
        if (entries.get(key)?.state === 'loading') entries.delete(key)
      } else record('failed')
      throw error
    }
  }

  /** The class tile of a tile under z13 as the worker takes it, or undefined with no data. */
  const classesOf = async (tile: TileId, signal: AbortSignal): Promise<TileInput | undefined> => {
    const key = `classes/${nameOf(tile)}`
    if (textures.has(key)) return { key }
    const read = await data.getClasses(tile, signal)
    if (read.coverage !== 'data') return undefined
    // A copy: the bytes are moved to the worker, and others may hold the same read.
    return { key, data: read.data.slice(0), holes: await data.holes(tile, signal) }
  }

  /** Paints again if a neighbour that was missing is in memory now. */
  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = undefined
      // A repaint asks for the whole view again: it waits for what is on its way.
      if (busy > 0) return schedule()
      const missing = new Map<string, TileId>()
      for (const entry of entries.values()) {
        for (const tile of entry.missing) missing.set(`${tile.x}/${tile.y}`, tile)
      }
      if ([...missing.values()].some((tile) => data.peekDem(tile))) reload()
    }, REPAINT_DELAY_MS)
  }

  const add = () => {
    // The worker can say so before the style is there: then nothing is read for it either.
    if (unavailable) return
    map.addSource(FILTER_LAYER, {
      type: 'raster',
      tiles: [url()],
      tileSize: SIZE,
      minzoom: SLOPE_MIN_ZOOM,
      maxzoom: SLOPE_FINEST_ZOOM,
    })
    // Above the slope colours, under the lines and the names.
    const layers = map.getStyle().layers.map((layer) => layer.id)
    map.addLayer(
      {
        id: FILTER_LAYER,
        type: 'raster',
        source: FILTER_LAYER,
        minzoom: filterMinZoom(filter),
        // Linear: the edge is thinner than a screen pixel at the zooms a tile is made for.
        paint: { 'raster-resampling': 'linear', 'raster-fade-duration': 0 },
      },
      layers[layers.indexOf(SLOPE_LAYER) + 1],
    )
  }

  protocols.add(FILTER_LAYER, paint)
  start()
  const offRead = data.onDemRead(schedule)
  map.on('move', lookAgain)
  map.on('moveend', onMoveEnd)
  map.on('idle', onIdle)
  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)

  return {
    setFilter(next: TerrainFilter) {
      if (next === filter || unavailable) return
      filter = next
      entries.clear()
      lookAgain()
      // The whole zoom range of MapLibre above it.
      if (map.getLayer(FILTER_LAYER)) map.setLayerZoomRange(FILTER_LAYER, filterMinZoom(next), 24)
      reload()
      tell()
    },
    /** For tests: loses the worker's context. */
    lose() {
      worker?.postMessage({ type: 'lose' }, [])
    },
    /** Takes the layer away and frees the worker, and with it its textures. */
    destroy() {
      destroyed = true
      clearTimeout(timer)
      offRead()
      map.off('move', lookAgain)
      map.off('moveend', onMoveEnd)
      map.off('idle', onIdle)
      map.off('style.load', add)
      // A map that has been removed has no style left to take them from.
      if (map.style) {
        if (map.getLayer(FILTER_LAYER)) map.removeLayer(FILTER_LAYER)
        if (map.getSource(FILTER_LAYER)) map.removeSource(FILTER_LAYER)
      }
      protocols.remove(FILTER_LAYER)
      stop()
    },
  }
}
