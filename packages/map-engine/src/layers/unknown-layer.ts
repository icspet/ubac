/**
 * The grey over ground that is not known (spec 021): one fill layer under the colours of the view,
 * over the tiles with no data, those whose index could not be read and those that failed. Where
 * there are colours, even of a coarser tile, they cover it.
 */
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { coverageOf, viewFootprint } from '../aerial/area'
import { glacierLayerIds } from '../glacier/layer'
import { type RevealMap, retryFailedTiles, shownFailedTiles } from '../reveal/reveal'
import type { TileId } from '../slope/core'
import { SLOPE_BASE_ZOOM } from '../slope/zooms'
import { UNKNOWN_COLOUR, UNKNOWN_OPACITY } from '../unknown/colour'
import { type GapFinder, type Gaps, gapsInSight, outermost, rectangles } from '../unknown/ground'

export const UNKNOWN_LAYER = 'ubac-unknown'

/** Wait after the map stops, so that a quick series of moves costs one look. */
const SETTLE_MS = 200

export interface UnknownState {
  /** Under the first zoom of the view nothing is painted, and nothing is marked. */
  zoomedOut: boolean
  /** `pending` until the indexes under the first view have been read. */
  gaps: Gaps | 'pending'
  /** Ground in view that could not be read: its index, or a tile of the colours. */
  failed: boolean
}

export const UNKNOWN_PENDING: UnknownState = { zoomedOut: false, gaps: 'pending', failed: false }

export interface UnknownView {
  /** The source that carries the colours, whose failed tiles are marked. */
  source: string
  minZoom: number
  find: GapFinder
  /** The layer of the colours that the grey goes right under, where it is not the glacier hatch. */
  under?: string
}

export function createUnknownLayer(
  map: MapLibreMap,
  { source, minZoom, find, under }: UnknownView,
  onState: (state: UnknownState) => void,
) {
  const life = new AbortController()
  let reading: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  let added = false
  /** The tiles last looked at, and what was found: `undefined` until the first answer. */
  let covering: TileId[] = []
  let missing: TileId[] | undefined
  let unread: TileId[] = []
  /** The tiles of `covering` read or being read. */
  let asked: string | undefined
  let drawn = ''
  let said = ''

  const tell = (state: UnknownState) => {
    const next = JSON.stringify(state)
    if (next === said) return
    said = next
    onState(state)
  }

  /** Whether any of a tile is on the screen. */
  const onScreen = () => {
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    const ring = viewFootprint(width, height, map.getPitch(), map.getVerticalFieldOfView()).map(
      (point) => {
        const { lng, lat } = map.unproject(point)
        return [lng, lat] as const
      },
    )
    const area = [ring]
    return (tile: TileId) => coverageOf(area, tile) !== 'outside'
  }

  /** `looked`: the view may have moved, so what of it shows is worked out again. */
  const render = (looked: boolean) => {
    frame = 0
    if (life.signal.aborted || !map.style || !added) return
    const zoomedOut = map.getZoom() < minZoom
    const failed = zoomedOut
      ? []
      : shownFailedTiles(map as unknown as RevealMap, source).concat(unread)
    const marked = zoomedOut ? [] : outermost([...(missing ?? []), ...failed])
    const key = marked.map(({ z, x, y }) => `${z}/${x}/${y}`).join()
    if (key !== drawn) {
      drawn = key
      ;(map.getSource(UNKNOWN_LAYER) as GeoJSONSource).setData(rectangles(marked))
    } else if (!looked) return
    if (zoomedOut) return tell({ zoomedOut, gaps: 'none', failed: false })
    const gaps = missing ? gapsInSight(covering, missing, onScreen()) : 'pending'
    tell({ zoomedOut, gaps, failed: failed.length > 0 })
  }

  /** Once for the tiles that change together. */
  const renderSoon = () => {
    frame ||= requestAnimationFrame(() => render(false))
  }

  const look = async () => {
    clearTimeout(timer)
    if (life.signal.aborted || !added) return
    if (map.getZoom() < minZoom) return render(true)
    const tiles = map
      .coveringTiles({
        tileSize: 512,
        maxzoom: SLOPE_BASE_ZOOM,
        roundZoom: true,
        // MapLibre reads it and does not type it (`filter-layer.ts` too).
        terrain: map.terrain ?? undefined,
      } as Parameters<MapLibreMap['coveringTiles']>[0])
      .map((tile) => tile.canonical)
    const key = tiles.map(({ z, x, y }) => `${z}/${x}/${y}`).join()
    // The same tiles, read or on their way, and nothing to try again.
    if (key === asked && unread.length === 0) return render(true)
    asked = key
    reading?.abort()
    const current = new AbortController()
    reading = current
    let found: Awaited<ReturnType<GapFinder>>
    try {
      const before = { missing: missing ?? [], unread }
      found = await find(tiles, current.signal, (part) => {
        if (current.signal.aborted) return
        // Shown as it is found: a slow phone takes seconds to read a wide view.
        covering = tiles
        missing = [...before.missing, ...part.missing]
        unread = [...before.unread, ...part.unread]
        renderSoon()
      })
    } catch (error) {
      if (current.signal.aborted) return
      console.error('Cannot work out the ground with no data:', error)
      // Nothing could be checked, so nothing is taken as covered.
      found = { missing: [], unread: tiles }
    }
    if (current.signal.aborted) return
    covering = tiles
    missing = found.missing
    unread = found.unread
    render(true)
  }

  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void look(), SETTLE_MS)
  }

  const onMoveStart = () => {
    clearTimeout(timer)
    // What was being read is of a view left behind.
    if (reading && !reading.signal.aborted) {
      reading.abort()
      asked = undefined
    }
  }
  const retry = () => retryFailedTiles(map as unknown as RevealMap, source)
  const onMoveEnd = (event: { originalEvent?: unknown }) => {
    // A pan by hand asks again for what failed.
    if (event.originalEvent) retry()
    schedule()
  }
  const onTile = (event: object) => {
    const { sourceId, tile } = event as { sourceId?: unknown; tile?: unknown }
    if (sourceId === source && tile) renderSoon()
  }

  const add = () => {
    added = true
    const beneath = under && map.getLayer(under) ? under : glacierLayerIds()[0]
    map.addSource(UNKNOWN_LAYER, { type: 'geojson', data: rectangles([]) })
    map.addLayer(
      {
        id: UNKNOWN_LAYER,
        type: 'fill',
        source: UNKNOWN_LAYER,
        paint: {
          'fill-color': UNKNOWN_COLOUR,
          'fill-opacity': UNKNOWN_OPACITY,
          'fill-antialias': false,
        },
      },
      beneath,
    )
    void look()
  }

  map.on('movestart', onMoveStart)
  map.on('moveend', onMoveEnd)
  // The terrain loads after a move ends, and moves the ground under the screen.
  map.on('idle', schedule)
  map.on('error', onTile)
  map.on('sourcedata', onTile)
  if (map.getLayer(glacierLayerIds()[0] as string)) add()
  else map.once('style.load', add)

  return {
    /** Asks again for what failed. */
    retry() {
      retry()
      void look()
    },
    destroy() {
      life.abort()
      reading?.abort()
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      map.off('movestart', onMoveStart)
      map.off('moveend', onMoveEnd)
      map.off('idle', schedule)
      map.off('error', onTile)
      map.off('sourcedata', onTile)
      map.off('style.load', add)
      // A map that has been removed has no style left to take them from.
      if (map.style && added) {
        map.removeLayer(UNKNOWN_LAYER)
        map.removeSource(UNKNOWN_LAYER)
      }
    },
  }
}
