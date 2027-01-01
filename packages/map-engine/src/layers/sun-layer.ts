/**
 * Sun and shade on the map (spec 016): pictures over the relief, a fine one under the middle of the
 * view and coarser ones around it, made in a worker. What none covers is marked as not known.
 * Loaded when the view is picked and removed when it is left.
 */
import type { GeoJSONSource, ImageSource, Map as MapLibreMap } from 'maplibre-gl'
import { viewFootprint } from '../aerial/area'
import { mapWorker } from '../map-worker'
import { HILLSHADE_LAYER, SHARP_LAYER } from '../relief/sharp-relief'
import { askAgain, RETRY_LAST_MS } from '../reveal/again'
import type { TileId } from '../slope/core'
import type { ReliefData } from '../slope/dem-source'
import {
  type Block,
  cellAt,
  cornersOf,
  listed,
  PICTURES,
  type Picture,
  type Pictures,
  SUN_MIN_ZOOM,
  type SunView,
  sameBlock,
  sunBlocks,
  tilesOf,
} from '../sun/ground'
import { sunPosition } from '../sun/position'
import { SHADE, SUN } from '../sun/shade'
import type {
  GroundBlock,
  GroundTile,
  Shade,
  SunAnswer,
  SunJob,
  SunReply,
  SunRequest,
} from '../sun/worker'
import { UNKNOWN_COLOUR, UNKNOWN_OPACITY } from '../unknown/colour'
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

export const SUN_LAYERS = {
  near: 'ubac-sun-near',
  mid: 'ubac-sun-mid',
  far: 'ubac-sun-far',
  beyond: 'ubac-sun-beyond',
}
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

const createSunWorker = () => mapWorker<JobPort<SunRequest, SunReply>>('sun')

interface Ground {
  ground: Pictures<GroundBlock>
  missing: boolean
}

/** The same for each picture there is. */
const each = <T, R>(all: Pictures<T>, make: (one: T) => R) =>
  Object.fromEntries(listed(all).map(([name, one]) => [name, make(one)])) as unknown as Pictures<R>

const sameBlocks = (a: Pictures<Block> | undefined, b: Pictures<Block>) =>
  a !== undefined &&
  PICTURES.every((name) => {
    const [one, other] = [a[name], b[name]]
    return one === other || (other !== undefined && sameBlock(one, other))
  })

export function createSunLayer(map: MapLibreMap, options: SunLayerOptions) {
  const { getRelief, onState } = options
  const run = workerJobs<SunJob, SunAnswer>(options.createWorker ?? createSunWorker, {
    cannot: 'Cannot compute the shade',
    failed: 'The sun worker failed',
  })
  const life = new AbortController()
  let at = options.at
  /** The blocks asked for last, the terrain read and not sent yet, and what the worker holds. */
  let asked: Pictures<Block> | undefined
  let read: Ground | undefined
  let held: { blocks: Pictures<Block>; missing: boolean } | undefined
  let reading: AbortController | undefined
  /** The terrain of the last look that failed, and not what the archive does not have. */
  let unread: TileId[] = []
  let shown: { blocks: Pictures<Block>; shades: Pictures<Shade> } | undefined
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
      incomplete: shown !== undefined && (held?.missing === true || !coversView(shown.blocks.far)),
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
    // A picture that waited for its frame comes after the view was left: its source would stay.
    if (!shown || !added || !map.style || life.signal.aborted) return
    const block = shown.blocks[name]
    const image = shown.shades[name]?.image
    const old = placed[name]
    if (old === image) return
    if (block && image) {
      if (!map.getSource(SUN_LAYERS[name])) addPicture(name, block)
      const source = map.getSource(SUN_LAYERS[name]) as ImageSource
      source.updateImage({ image, coordinates: cornersOf(block) })
    } else removeLayer(SUN_LAYERS[name])
    if (image) placed[name] = image
    else delete placed[name]
    old?.close()
  }

  const setBeyond = () =>
    (map.getSource(SUN_LAYERS.beyond) as GeoJSONSource).setData(beyond(shown?.blocks.far))

  const show = (shades: SunAnswer, blocks: Pictures<Block>) => {
    const old = shown
    const moved = !sameBlocks(old?.blocks, blocks)
    shown = { blocks, shades }
    pictures++
    // A picture that a newer one overtakes before it is on the map.
    if (old) {
      for (const [name, { image }] of listed(old.shades)) if (image !== placed[name]) image.close()
    }
    if (!added || !map.style) return
    if (moved) {
      setBeyond()
      for (const name of PICTURES) place(name)
      return
    }
    // An upload holds the page for as long as its picture is big: one in each frame.
    place('near')
    map.once('render', () => {
      place('mid')
      map.once('render', () => place('far'))
    })
  }

  /** With no answer for the hour asked, the last one would show sun where there may be none. */
  const clear = () => {
    if (!shown) return
    const { shades } = shown
    shown = undefined
    pictures++
    if (added && map.style) {
      for (const name of PICTURES) removeLayer(SUN_LAYERS[name])
      setBeyond()
      lightRelief()
    }
    free(shades)
  }

  const free = (shades: Pictures<Shade>) => {
    for (const name of PICTURES) {
      const image = shades[name]?.image
      image?.close()
      if (placed[name] !== image) placed[name]?.close()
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
        const given = read
        read = undefined
        const blocks = given ? each(given.ground, ({ block }) => block) : held?.blocks
        if (!blocks) return
        const { lng, lat } = map.getCenter()
        const { altitude, azimuth } = sunPosition(at, lng, lat)
        const answer = await run(
          { sun: { altitude, azimuth }, ...(given && { ground: given.ground }) },
          life.signal,
          given
            ? listed(given.ground).flatMap(([, { tiles }]) => tiles.flatMap((t) => t?.data ?? []))
            : [],
        )
        if (given) held = { blocks, missing: given.missing }
        down = altitude <= 0
        failed = false
        show(answer, blocks)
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
    const broken: TileId[] = []
    const tiles = await Promise.all(
      tilesOf(block).map(async (tile): Promise<GroundTile | undefined> => {
        try {
          const relief = await getRelief(tile, signal)
          // Coarser ground moves the shadows, so it stands in but is told of.
          if (relief?.failure) {
            missing = true
            broken.push(tile)
          }
          if (relief) return { data: relief.data, window: relief.window }
        } catch (error) {
          signal.throwIfAborted()
          broken.push(tile)
          console.error(`Cannot read the terrain ${tile.z}/${tile.x}/${tile.y}:`, error)
        }
        missing = true
        return undefined
      }),
    )
    return { block, tiles, missing, broken }
  }

  const look = async () => {
    if (isFar()) return tell()
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    const { lng, lat } = map.getCenter()
    seen = outline()
    const blocks = sunBlocks({ lng, lat, zoom: map.getZoom(), width, height, outline: seen })
    if (sameBlocks(asked, blocks)) return tell()
    asked = blocks
    reading?.abort()
    const abort = new AbortController()
    reading = abort
    tell()
    try {
      const made = await Promise.all(
        listed(blocks).map(
          async ([name, block]) => [name, await readBlock(block, abort.signal)] as const,
        ),
      )
      if (abort.signal.aborted) return
      reading = undefined
      const ground = Object.fromEntries(made) as unknown as Pictures<GroundBlock>
      read = { ground, missing: made.some(([, { missing }]) => missing) }
      unread = made.flatMap(([, { broken }]) => broken)
      if (unread.length > 0) again.later()
      recompute()
    } catch (error) {
      if (!abort.signal.aborted) throw error
    }
  }

  const lookAgain = () => {
    failed = false
    asked = undefined
    void look()
  }

  /** Nothing changes on the screen until some of what failed can be read. */
  const again = askAgain(async () => {
    // A look under way asks by itself if it fails.
    if (reading || unread.length === 0) return
    if (isFar()) return again.later()
    const tiles = unread
    const signal = AbortSignal.any([life.signal, AbortSignal.timeout(RETRY_LAST_MS)])
    const whole = await Promise.all(
      tiles.map((tile) =>
        getRelief(tile, signal).then(
          // An answer too: the archive has no such tile.
          (relief) => !relief?.failure,
          () => false,
        ),
      ),
    )
    // The view moved meanwhile, or was left.
    if (life.signal.aborted || reading || unread !== tiles) return
    if (whole.includes(true)) lookAgain()
    else again.laterFromNow()
  })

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
    map.addSource(SUN_LAYERS.beyond, { type: 'geojson', data: beyond(shown?.blocks.far) })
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

  /** The style rebuilt after the graphics were lost has the sources, not the pictures in them. */
  const rebuilt = () => {
    if (!added) return
    for (const name of PICTURES) {
      const old = placed[name]
      if (old !== shown?.shades[name]?.image) old?.close()
      delete placed[name]
      place(name)
    }
  }

  const onMoveEnd = () => void look()
  map.on('moveend', onMoveEnd)
  // The terrain loads after a move ends, and moves the ground under the screen's corners.
  map.on('idle', onMoveEnd)
  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)
  map.on('style.load', rebuilt)
  void look()

  return {
    setTime(next: Date) {
      if (next.getTime() === at.getTime()) return
      at = next
      // With no terrain in the worker, it is read again.
      if (failed) lookAgain()
      else recompute()
    },
    /**
     * What the map shows at a place, so of the hour before for as long as the next is computed.
     * Undefined where nothing is shown.
     */
    lightAt(lng: number, lat: number): Light | undefined {
      if (!shown || isFar()) return undefined
      for (const [name, block] of listed(shown.blocks)) {
        const cell = cellAt(block, lng, lat)
        if (cell === undefined) continue
        const value = shown.shades[name]?.cells[cell]
        return value === SUN ? 'sun' : value === SHADE ? 'shade' : 'unknown'
      }
      return 'unknown'
    },
    retry: lookAgain,
    destroy() {
      life.abort()
      again.stop()
      reading?.abort()
      map.off('moveend', onMoveEnd)
      map.off('idle', onMoveEnd)
      map.off('style.load', add)
      map.off('style.load', rebuilt)
      // A map that has been removed has no style left to take them from.
      if (map.style) {
        lightRelief()
        for (const id of Object.values(SUN_LAYERS)) removeLayer(id)
      }
      if (shown) free(shown.shades)
      run.stop('The sun view was left')
    },
  }
}
