/**
 * The colours of a view appear all at once (spec 009): their layers are held at opacity 0 until
 * every tile of the view is there, or until a limit, and then come in together. Opacity is used
 * because MapLibre gives raster tiles no fade of their own over 3D terrain.
 */

/** After the map comes to rest, what there is gets shown, however much is missing. */
export const REVEAL_LIMIT_MS = 2000
export const REVEAL_FADE_MS = 300

/** Event data of a programmatic flight: `map.flyTo(options, { [FLIGHT]: destination })`. */
export const FLIGHT = 'ubacFlight'

export interface Destination {
  center: readonly [number, number]
  zoom: number
  pitch: number
  bearing: number
}

/** `incomplete`: a read failed, so part of the colours may be missing. */
export type ColourState = 'loading' | 'incomplete' | 'shown'

/** The part of the MapLibre map used here, so tests can stand one in. */
export interface RevealMap {
  /** Undefined once the map is gone. */
  style: unknown
  getLayer: (id: string) => unknown
  getPaintProperty: (layer: string, name: string) => unknown
  setPaintProperty: (layer: string, name: string, value: unknown) => unknown
  getSource: (id: string) => unknown
  isSourceLoaded: (id: string) => boolean
  isMoving: () => boolean
  /** Reads the tiles of a source again, the failed ones too. */
  refreshTiles: (source: string) => unknown
  triggerRepaint: () => void
  on: (type: string, listener: (event: object) => void) => unknown
  off: (type: string, listener: (event: object) => void) => unknown
}

/** The part of a MapLibre tile read here. It sets `aborted` on a failed tile that leaves the view. */
interface FailedTile {
  state: string
  aborted?: boolean
}

const watched = new WeakMap<object, (source: string) => boolean>()

/**
 * Keeps the tiles that failed, by source, and says whether a source still has one. MapLibre never
 * asks for such a tile again: it stays blank until it leaves the view or the source is refreshed.
 * Call it when the map is made, because a tile can fail before the view that colours it is picked.
 */
export function watchFailedTiles(map: Pick<RevealMap, 'on'>): (source: string) => boolean {
  const known = watched.get(map)
  if (known) return known
  const failed = new Map<string, Set<FailedTile>>()
  // A read given up because the map moved fires no error.
  map.on('error', (event) => {
    const { sourceId, tile } = event as { sourceId?: string; tile?: FailedTile }
    if (!sourceId || !tile) return
    failed.set(sourceId, (failed.get(sourceId) ?? new Set()).add(tile))
  })
  const has = (source: string) => {
    const tiles = failed.get(source)
    for (const tile of tiles ?? []) {
      if (tile.state === 'loaded' || tile.aborted) tiles?.delete(tile)
    }
    return Boolean(tiles?.size)
  }
  watched.set(map, has)
  return has
}

export interface Colours {
  /** The source whose tiles carry the colours. */
  source: string
  /** Each layer of the view with its opacity property. */
  layers: readonly (readonly [layer: string, property: string])[]
}

export interface RevealOptions extends Colours {
  limitMs: number
  /** Makes the change of the held colours coming in soft (see `crossfade`). Returns its stop. */
  fade?: (change: () => void) => () => void
  /** Whether all the colours of the view are on the map. */
  onChange: (state: ColourState) => void
  onFlight?: (destination: Destination) => void
}

export function createReveal(map: RevealMap, options: RevealOptions) {
  const { source, layers, limitMs, fade, onChange, onFlight } = options
  /** The opacity each held layer had, to put it back. */
  const before = new Map<string, unknown>()
  let held = false
  /** A frame has been drawn since the hold, so the map has asked for the tiles of this view. */
  let drawn = false
  let waiting = false
  /** The colours are let go but the change under the fade is not made yet. */
  let coming = false
  // Before the listeners below, so that a failed tile is known when they hear of it.
  const failedTiles = watchFailedTiles(map)
  /** Something of the source other than a tile has failed since the camera last flew. */
  let failed = false
  let state: ColourState = 'shown'
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopFade: (() => void) | undefined

  // No paint transition: over 3D terrain only its first frame would be drawn.
  const set = (layer: string, property: string, value: unknown) => {
    map.setPaintProperty(layer, `${property}-transition`, { duration: 0, delay: 0 })
    map.setPaintProperty(layer, property, value)
  }

  /** Also takes the layers added after the hold. */
  const hide = () => {
    for (const [layer, property] of layers) {
      if (before.has(layer) || !map.getLayer(layer)) continue
      before.set(layer, map.getPaintProperty(layer, property))
      set(layer, property, 0)
    }
  }

  const restore = () => {
    coming = false
    for (const [layer, property] of layers) {
      if (before.has(layer) && map.getLayer(layer)) set(layer, property, before.get(layer))
    }
    before.clear()
  }

  const endFade = () => {
    stopFade?.()
    stopFade = undefined
  }

  const disarm = () => {
    clearTimeout(timer)
    timer = undefined
  }

  // Before a frame the map has not asked for new tiles, and the old ones still look loaded.
  const there = () =>
    drawn && !waiting && Boolean(map.getSource(source)) && map.isSourceLoaded(source)

  const report = () => {
    // A failed tile stays said while it is asked for again, so the words do not flicker.
    const missing = failed || failedTiles(source)
    const now = held || coming ? 'loading' : missing ? 'incomplete' : there() ? 'shown' : 'loading'
    if (now !== state) {
      state = now
      onChange(now)
    }
  }

  const open = () => {
    held = false
    disarm()
    const show = () => {
      restore()
      report()
    }
    coming = true
    if (fade) stopFade = fade(show)
    else show()
  }

  const arm = () => {
    disarm()
    timer = setTimeout(open, limitMs)
  }

  const check = () => {
    if (held) hide()
    if (held && there() && !map.isMoving()) open()
    else report()
  }

  const hold = () => {
    endFade()
    held = true
    coming = false
    drawn = false
    hide()
    if (map.isMoving()) disarm()
    else arm()
    report()
    map.triggerRepaint()
  }

  const retry = () => {
    if (map.getSource(source) && failedTiles(source)) map.refreshTiles(source)
  }

  const listeners: [string, (event: object) => void][] = [
    [
      'render',
      () => {
        drawn = true
        check()
      },
    ],
    ['sourcedata', check],
    [
      'error',
      (event) => {
        // A failed tile counts as loaded, and no `sourcedata` or frame follows it.
        const { sourceId, tile } = event as { sourceId?: unknown; tile?: unknown }
        if (sourceId !== source) return
        if (!tile) failed = true
        check()
      },
    ],
    ['idle', check],
    [
      'movestart',
      (event) => {
        // A hand on the map hides nothing, and shows what was held.
        if ('originalEvent' in event && event.originalEvent) {
          if (held) open()
          // The picture of a fade does not move with the map.
          endFade()
          restore()
          return
        }
        disarm()
        const destination = (event as Record<string, Destination | undefined>)[FLIGHT]
        if (!destination) {
          if (!held) {
            endFade()
            restore()
          }
          return
        }
        failed = false
        onFlight?.(destination)
        hold()
      },
    ],
    [
      'moveend',
      (event) => {
        // A pan by hand asks again for what failed.
        if ('originalEvent' in event && event.originalEvent && !held) retry()
        if (!held) return
        // The camera has stopped on tiles that the next frame asks for.
        drawn = false
        arm()
        map.triggerRepaint()
      },
    ],
  ]
  for (const [type, listener] of listeners) map.on(type, listener)

  return {
    /** Also asks again for what failed: the view has just been picked. */
    hold() {
      retry()
      hold()
    },
    retry,
    /** Something beside the tiles is missing too, as the ratings of a bulletin. */
    wait(value: boolean) {
      if (value === waiting) return
      waiting = value
      if (!value) {
        // What was waited for changes the layers, which the map takes in at its next frame.
        drawn = false
        map.triggerRepaint()
      }
      check()
    },
    destroy() {
      for (const [type, listener] of listeners) map.off(type, listener)
      disarm()
      endFade()
      if (map.style) restore()
    },
  }
}
