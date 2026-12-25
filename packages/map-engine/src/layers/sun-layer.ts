/**
 * Sun and shade on the map (spec 016): two pictures over the relief, a fine one under the middle
 * of the view and a coarse one around it, made in a worker. What neither covers is marked as not
 * known. Loaded when the view is picked and removed when it is left.
 */
import type { GeoJSONSource, ImageSource, Map as MapLibreMap } from 'maplibre-gl'
import { viewFootprint } from '../aerial/area'
import { HILLSHADE_LAYER, SHARP_LAYER } from '../relief/sharp-relief'
import type { TileId } from '../slope/core'
import type { ReliefData } from '../slope/dem-source'
import {
  type Block,
  cellAt,
  cornersOf,
  SUN_MIN_ZOOM,
  type SunView,
  sameBlock,
  sunBlocks,
  tilesOf,
} from '../sun/ground'
import { UNKNOWN_COLOUR, UNKNOWN_OPACITY } from '../sun/paint'
import { sunPosition } from '../sun/position'
import { SHADE, SUN } from '../sun/shade'
import type {
  GroundBlock,
  GroundTile,
  SunAnswer,
  SunJob,
  SunReply,
  SunRequest,
} from '../sun/worker'
import { type JobPort, workerJobs } from '../worker-jobs'
import { SLOPE_LAYER } from './slope-layer'

export type Light = 'sun' | 'shade' | 'unknown'

export interface SunState {
  /** `far`: the map is too far out, and nothing is computed. */
  status: 'loading' | 'shown' | 'failed' | 'far'
  /** Some terrain could not be read as finely as it should: it may be the next time. */
  missing: boolean
  /** Some ground in view is not computed, for want of terrain or because it is too far. */
  incomplete: boolean
  /** Another number each time `lightAt` may answer something else. */
  pictures: number
  /** The sun is under the horizon in the middle of the view. */
  down: boolean
}

export interface SunLayerOptions {
  /** `sunRelief` of `protocols.ts` is the app's. Undefined where there is no elevation. */
  getRelief: (tile: TileId, signal: AbortSignal) => Promise<ReliefData | undefined>
  at: Date
  onState: (state: SunState) => void
  createWorker?: () => JobPort<SunRequest, SunReply>
}

export const SUN_LAYERS = { near: 'ubac-sun-near', far: 'ubac-sun-far', beyond: 'ubac-sun-beyond' }
const PICTURES = ['far', 'near'] as const
type Picture = (typeof PICTURES)[number]
/** All that the map can show. */
const EUROPE: Ring = [
  [-40, 25],
  [60, 25],
  [60, 75],
  [-40, 75],
  [-40, 25],
]
type Ring = [number, number][]

/** The ground outside a block: all of it while there is none. */
const beyond = (block?: Block): Parameters<GeoJSONSource['setData']>[0] => {
  const corners = block && cornersOf(block)
  const hole = corners && [[...corners, corners[0]] as Ring]
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [EUROPE, ...(hole ?? [])] },
  }
}

const createSunWorker = () =>
  new Worker(new URL('../sun/worker-entry.ts', import.meta.url), {
    type: 'module',
  }) as unknown as JobPort<SunRequest, SunReply>

interface Ground {
  near: GroundBlock
  far: GroundBlock
  missing: boolean
}

export function createSunLayer(map: MapLibreMap, options: SunLayerOptions) {
  const { getRelief, onState } = options
  const run = workerJobs<SunJob, SunAnswer>(options.createWorker ?? createSunWorker, {
    cannot: 'Cannot compute the shade',
    failed: 'The sun worker failed',
  })
  const life = new AbortController()
  let at = options.at
  /** The blocks asked for last, the terrain read and not sent yet, and what the worker holds. */
  let asked: { near: Block; far: Block } | undefined
  let read: Ground | undefined
  let held: (Omit<Ground, 'near' | 'far'> & { near: Block; far: Block }) | undefined
  let reading: AbortController | undefined
  let shown:
    | {
        near: Block
        far: Block
        cells: Record<Picture, Uint8Array>
        images: Record<Picture, ImageBitmap>
      }
    | undefined
  /** What the map holds, which it keeps to draw again: closed once another takes its place. */
  const placed: Partial<Record<Picture, ImageBitmap>> = {}
  let pictures = 0
  let working = false
  let stale = false
  let failed = false
  let down = false
  let added = false
  /** The ground in view, as the last look found it. */
  let seen: SunView['outline'] = []

  const isFar = () => map.getZoom() < SUN_MIN_ZOOM

  const tell = () => {
    if (life.signal.aborted) return
    onState({
      status: isFar()
        ? 'far'
        : failed
          ? 'failed'
          : working || stale || reading || !shown
            ? 'loading'
            : 'shown',
      missing: shown !== undefined && held?.missing === true,
      incomplete: shown !== undefined && (held?.missing === true || !coversView(shown.far)),
      pictures: isFar() ? -1 : pictures,
      down,
    })
  }

  /** Asks the terrain for each point, which is slow: once for each look. */
  const outline = () => {
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    return viewFootprint(width, height, map.getPitch(), map.getVerticalFieldOfView()).map((p) => {
      const { lng, lat } = map.unproject(p)
      return [lng, lat] as const
    })
  }
  const coversView = (far: Block) => seen.every(([lng, lat]) => cellAt(far, lng, lat) !== undefined)

  /** Gives the map the last picture. It uploads it once, and drapes it again over the 3D relief. */
  const place = (name: Picture) => {
    if (!shown || !added || !map.style) return
    const image = shown.images[name]
    const old = placed[name]
    if (old === image) return
    if (!map.getSource(SUN_LAYERS[name])) addPicture(name, shown[name])
    const source = map.getSource(SUN_LAYERS[name]) as ImageSource
    source.updateImage({ image, coordinates: cornersOf(shown[name]) })
    placed[name] = image
    old?.close()
  }

  const setBeyond = () =>
    (map.getSource(SUN_LAYERS.beyond) as GeoJSONSource).setData(beyond(shown?.far))

  const show = ({ near, far }: SunAnswer, blocks: { near: Block; far: Block }) => {
    const old = shown
    const moved = !old || !sameBlock(old.near, blocks.near) || !sameBlock(old.far, blocks.far)
    shown = {
      ...blocks,
      cells: { near: near.cells, far: far.cells },
      images: { near: near.image, far: far.image },
    }
    pictures++
    // A picture that a newer one overtakes before it is on the map.
    for (const name of PICTURES)
      if (old && old.images[name] !== placed[name]) old.images[name].close()
    if (!added || !map.style) return
    if (moved) {
      setBeyond()
      for (const name of PICTURES) place(name)
      return
    }
    // An upload holds the page for as long as its picture is big: one in each frame.
    place('near')
    map.once('render', () => place('far'))
  }

  /** With no answer for the hour asked, the last one would show sun where there may be none. */
  const clear = () => {
    if (!shown) return
    const { images } = shown
    shown = undefined
    pictures++
    if (added && map.style) {
      for (const name of PICTURES) removeLayer(SUN_LAYERS[name])
      setBeyond()
      lightRelief()
    }
    for (const name of PICTURES) {
      images[name].close()
      if (placed[name] !== images[name]) placed[name]?.close()
      delete placed[name]
    }
  }

  const removeLayer = (id: string) => {
    if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(id)) map.removeSource(id)
  }

  /**
   * The relief is shaded from where the sun is. With its usual light, from the north-west, ground in
   * the morning sun would be darker than ground in the shade. No azimuth: the usual light again.
   */
  const lightRelief = (azimuth?: number) => {
    for (const layer of [HILLSHADE_LAYER, SHARP_LAYER]) {
      if (!map.getLayer(layer)) continue
      map.setPaintProperty(
        layer,
        'hillshade-illumination-anchor',
        azimuth === undefined ? undefined : 'map',
      )
      map.setPaintProperty(layer, 'hillshade-illumination-direction', azimuth)
    }
  }

  /** One job at a time, always for the last hour and the last terrain asked for. */
  const work = async () => {
    if (working || life.signal.aborted || (!read && !held)) return
    working = true
    try {
      while (stale) {
        stale = false
        const ground = read
        read = undefined
        const blocks = ground ? { near: ground.near.block, far: ground.far.block } : held
        if (!blocks) return
        const { lng, lat } = map.getCenter()
        const { altitude, azimuth } = sunPosition(at, lng, lat)
        const answer = await run(
          { sun: { altitude, azimuth }, ...(ground && { ground }) },
          life.signal,
          ground
            ? [...ground.near.tiles, ...ground.far.tiles].flatMap((tile) => tile?.data ?? [])
            : [],
        )
        if (ground) held = { ...blocks, missing: ground.missing }
        down = altitude <= 0
        failed = false
        show(answer, { near: blocks.near, far: blocks.far })
        if (added && map.style) lightRelief(down ? undefined : azimuth)
        // While the hour is dragged, each picture is told of and not only the last.
        if (stale) tell()
      }
    } catch (error) {
      if (life.signal.aborted) return
      console.error(error)
      // The worker may be a new one, with no terrain.
      failed = true
      held = undefined
      clear()
    } finally {
      working = false
      tell()
    }
  }

  const recompute = () => {
    stale = true
    void work()
    tell()
  }

  const readBlock = async (block: Block, signal: AbortSignal) => {
    let missing = false
    const tiles = await Promise.all(
      tilesOf(block).map(async (tile): Promise<GroundTile | undefined> => {
        try {
          const relief = await getRelief(tile, signal)
          // Coarser ground moves the shadows, so it stands in but is told of.
          if (relief?.failure) missing = true
          if (relief) return { data: relief.data, window: relief.window }
        } catch (error) {
          signal.throwIfAborted()
          console.error(`Cannot read the terrain ${tile.z}/${tile.x}/${tile.y}:`, error)
        }
        missing = true
        return undefined
      }),
    )
    return { block, tiles, missing }
  }

  const look = async () => {
    if (isFar()) return tell()
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    const { lng, lat } = map.getCenter()
    seen = outline()
    const blocks = sunBlocks({ lng, lat, zoom: map.getZoom(), width, height, outline: seen })
    if (asked && sameBlock(asked.near, blocks.near) && sameBlock(asked.far, blocks.far)) {
      return tell()
    }
    asked = blocks
    reading?.abort()
    const abort = new AbortController()
    reading = abort
    tell()
    try {
      const [near, far] = await Promise.all([
        readBlock(blocks.near, abort.signal),
        readBlock(blocks.far, abort.signal),
      ])
      if (abort.signal.aborted) return
      reading = undefined
      const missing = near.missing || far.missing
      read = { near, far, missing }
      recompute()
    } catch (error) {
      if (!abort.signal.aborted) throw error
    }
  }

  const under = () => {
    // Above the slope colours, under the lines and the names.
    const layers = map.getLayersOrder()
    return layers[layers.lastIndexOf(SLOPE_LAYER) + 1]
  }

  const addPicture = (name: Picture, block: Block) => {
    map.addSource(SUN_LAYERS[name], {
      type: 'image',
      coordinates: cornersOf(block),
    } as Parameters<MapLibreMap['addSource']>[1])
    map.addLayer(
      {
        id: SUN_LAYERS[name],
        type: 'raster',
        source: SUN_LAYERS[name],
        minzoom: SUN_MIN_ZOOM,
        paint: { 'raster-fade-duration': 0 },
      },
      SUN_LAYERS.beyond,
    )
  }

  const add = () => {
    added = true
    map.addSource(SUN_LAYERS.beyond, { type: 'geojson', data: beyond(shown?.far) })
    map.addLayer(
      {
        id: SUN_LAYERS.beyond,
        type: 'fill',
        source: SUN_LAYERS.beyond,
        minzoom: SUN_MIN_ZOOM,
        paint: {
          'fill-color': UNKNOWN_COLOUR,
          'fill-opacity': UNKNOWN_OPACITY,
          'fill-antialias': false,
        },
      },
      under(),
    )
    for (const name of PICTURES) place(name)
  }

  const onMoveEnd = () => void look()
  map.on('moveend', onMoveEnd)
  // The terrain loads after a move ends, and moves the ground under the screen's corners.
  map.on('idle', onMoveEnd)
  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)
  void look()

  return {
    setTime(next: Date) {
      if (next.getTime() === at.getTime()) return
      at = next
      // With no terrain in the worker, it is read again.
      if (failed) this.retry()
      else recompute()
    },
    /**
     * What the map shows at a place, so of the hour before for as long as the next is computed.
     * Undefined where nothing is shown.
     */
    lightAt(lng: number, lat: number): Light | undefined {
      if (!shown || isFar()) return undefined
      for (const name of ['near', 'far'] as const) {
        const cell = cellAt(shown[name], lng, lat)
        if (cell === undefined) continue
        const value = shown.cells[name][cell]
        return value === SUN ? 'sun' : value === SHADE ? 'shade' : 'unknown'
      }
      return 'unknown'
    },
    retry() {
      failed = false
      asked = undefined
      void look()
    },
    destroy() {
      life.abort()
      reading?.abort()
      map.off('moveend', onMoveEnd)
      map.off('idle', onMoveEnd)
      map.off('style.load', add)
      // A map that has been removed has no style left to take them from.
      if (map.style) {
        lightRelief()
        for (const id of Object.values(SUN_LAYERS)) removeLayer(id)
      }
      run.stop('The sun view was left')
    },
  }
}
