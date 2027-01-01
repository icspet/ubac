import { isMissingLabelArchive } from '../labels/label-layers'
import { type RevealMap, retryFailedTiles, shownFailedTiles } from './reveal'
import { isStandIn, onStandIn, readsWhole } from './stand-ins'

/** The wait before the first try, which doubles with each one that fails, up to the last. */
export const RETRY_FIRST_MS = 4000
export const RETRY_LAST_MS = 60_000

/** MapLibre's tile manager: not public API, so every part may be missing. */
interface Manager {
  _sourceErrored?: boolean
  _source?: { load?: () => unknown; tiles?: string[] }
  _inViewTiles?: {
    getAllTiles: () => { tileID: { key: string; canonical: { z: number; x: number; y: number } } }[]
  }
  _reloadTile?: (key: string, state: 'reloading') => unknown
}

/** Tiles in view that show less detail than there is: each is drawn again once it can be read. */
function sharpen(manager: Manager, later: () => void) {
  const address = manager._source?.tiles?.[0]
  for (const { tileID } of (address && manager._inViewTiles?.getAllTiles()) || []) {
    const { z, x, y } = tileID.canonical
    const url = address?.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`) ?? ''
    if (!isStandIn(url)) continue
    readsWhole(url).then((whole) =>
      whole ? manager._reloadTile?.(tileID.key, 'reloading') : later(),
    )
  }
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

  const retry = () => {
    clearTimeout(timer)
    timer = undefined
    tried = Date.now()
    const { tileManagers = {} } = (map.style ?? {}) as { tileManagers?: Record<string, Manager> }
    for (const [source, manager] of Object.entries(tileManagers)) {
      if (missing.has(source)) continue
      // A source whose description could not be read has no tiles yet.
      if (manager._sourceErrored) manager._source?.load?.()
      else if (shownFailedTiles(map, source).length > 0) retryFailedTiles(map, source)
      sharpen(manager, later)
    }
  }
  const later = () => {
    if (timer) return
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
  map.on('error', failed)
  const stopStandIns = onStandIn(later)
  window.addEventListener('online', back)
  return () => {
    map.off('error', failed)
    stopStandIns()
    window.removeEventListener('online', back)
    clearTimeout(timer)
  }
}
