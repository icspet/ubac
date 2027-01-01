import { isMissingLabelArchive } from '../labels/label-layers'
import { type RevealMap, retryFailedTiles, shownFailedTiles } from './reveal'
import { drawnAgain, isStandIn, readsWhole } from './stand-ins'

/** The wait before the first try, which doubles with each one that fails, up to the last. */
export const RETRY_FIRST_MS = 4000
export const RETRY_LAST_MS = 60_000

/** MapLibre's tile manager: not public API, so every part may be missing. */
interface Manager {
  _sourceErrored?: boolean
  _source?: { load?: () => unknown; tiles?: string[] }
  _inViewTiles?: { getAllTiles: () => Drawn[] }
  _reloadTile?: (key: string, state: 'reloading') => unknown
}

interface Drawn {
  tileID: { key: string; canonical: { z: number; x: number; y: number } }
}

const inView = ({ _inViewTiles }: Manager) => _inViewTiles?.getAllTiles() ?? []

/** The tiles of a source in view that show less detail than there is, with their addresses. */
function blurred(manager: Manager): { url: string; tile: Drawn }[] {
  const address = manager._source?.tiles?.[0]
  if (!address) return []
  return inView(manager).flatMap((tile) => {
    const { z, x, y } = tile.tileID.canonical
    const url = address.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)
    return isStandIn(url, tile) ? { url, tile } : []
  })
}

/**
 * Asks again for what the map could not read, in every source: at once when the browser says that
 * the connection is back, and else after a while, because a phone with poor coverage says nothing.
 * MapLibre leaves a failed tile as it is until it is out of view. Returns its stop.
 */
export function retryFailures(map: Pick<RevealMap, 'on' | 'off' | 'style'>): () => void {
  let wait = RETRY_FIRST_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  let tried = 0
  /** Label archives that do not exist. */
  const missing = new Set<string>()
  let stopped = false
  /** The tiles whose finest data is being read. */
  const asking = new WeakSet<Drawn>()
  const toAsk = (manager: Manager) => blurred(manager).filter(({ tile }) => !asking.has(tile))

  const managers = () =>
    Object.entries(
      ((map.style ?? {}) as { tileManagers?: Record<string, Manager> }).tileManagers ?? {},
    )
  /** Each is drawn again once it can be read, and until then stays as it is. */
  const sharpen = (manager: Manager) => {
    for (const { url, tile } of toAsk(manager)) {
      asking.add(tile)
      readsWhole(url, AbortSignal.timeout(RETRY_LAST_MS)).then((whole) => {
        asking.delete(tile)
        if (!whole) {
          // From now, and not from when it was asked for: a read can take long to fail.
          tried = Date.now()
          return later()
        }
        // Out of view by now, the map would not draw it: left for when it is back.
        if (!inView(manager).includes(tile)) return
        drawnAgain(url, tile)
        return manager._reloadTile?.(tile.tileID.key, 'reloading')
      })
    }
  }

  const retry = () => {
    clearTimeout(timer)
    timer = undefined
    tried = Date.now()
    for (const [source, manager] of managers()) {
      if (missing.has(source)) continue
      // A source whose description could not be read has no tiles yet.
      if (manager._sourceErrored) manager._source?.load?.()
      else if (shownFailedTiles(map, source).length > 0) retryFailedTiles(map, source)
      sharpen(manager)
    }
  }
  const later = () => {
    if (timer || stopped) return
    // Nothing failed for a whole wait after the last try: this is another cut.
    if (Date.now() - tried > wait) wait = RETRY_FIRST_MS
    timer = setTimeout(retry, wait)
    wait = Math.min(2 * wait, RETRY_LAST_MS)
  }
  const failed = (event: object) => {
    const { sourceId, tile } = event as { sourceId?: string; tile?: unknown }
    if (!sourceId) return
    // Of the archive, not of one tile in an archive that is there.
    if (!tile && isMissingLabelArchive(event)) missing.add(sourceId)
    else later()
  }
  const back = () => {
    wait = RETRY_FIRST_MS
    retry()
  }
  // No error tells of them, and one that comes back into view is not read again.
  const settled = () => {
    if (managers().some(([, manager]) => toAsk(manager).length > 0)) later()
  }
  map.on('error', failed)
  map.on('idle', settled)
  window.addEventListener('online', back)
  return () => {
    stopped = true
    map.off('error', failed)
    map.off('idle', settled)
    window.removeEventListener('online', back)
    clearTimeout(timer)
  }
}
