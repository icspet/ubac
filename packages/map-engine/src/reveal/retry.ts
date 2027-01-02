import { isMissingLabelArchive } from '../labels/label-layers'
import { askAgain, RETRY_LAST_MS } from './again'
import { type RevealMap, retryFailedTiles, shownFailedTiles } from './reveal'
import { drawnAgain, isStandIn, readsWhole } from './stand-ins'

/** MapLibre's tile manager: not public API, so every part may be missing. */
interface Manager {
  _sourceErrored?: boolean
  _source?: { load?: () => unknown; tiles?: unknown }
  _inViewTiles?: { getAllTiles: () => Drawn[] }
  _reloadTile?: (key: string, state: 'reloading') => unknown
}

interface Drawn {
  tileID: { key: string; canonical: { z: number; x: number; y: number } }
}

const inView = ({ _inViewTiles }: Manager) => _inViewTiles?.getAllTiles() ?? []

/** The tiles of a source in view that show less detail than there is, with their addresses. */
function blurred(manager: Manager): { url: string; tile: Drawn }[] {
  const tiles = manager._source?.tiles
  // An image has no addresses, and keeps what it draws under that name.
  const address: unknown = Array.isArray(tiles) ? tiles[0] : undefined
  if (typeof address !== 'string') return []
  return inView(manager).flatMap((tile) => {
    const { z, x, y } = tile.tileID.canonical
    const url = address.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)
    return isStandIn(url, tile) ? { url, tile } : []
  })
}

/**
 * Asks again for what the map could not read, in every source, when `askAgain` says. MapLibre
 * leaves a failed tile as it is until it is out of view. Returns its stop.
 */
export function retryFailures(map: Pick<RevealMap, 'on' | 'off' | 'style'>): () => void {
  /** Label archives that do not exist. */
  const missing = new Set<string>()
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
        if (!whole) return again.laterFromNow()
        // Out of view by now, the map would not draw it: left for when it is back.
        if (!inView(manager).includes(tile)) return
        drawnAgain(url, tile)
        return manager._reloadTile?.(tile.tileID.key, 'reloading')
      })
    }
  }

  const again = askAgain(() => {
    for (const [source, manager] of managers()) {
      if (missing.has(source)) continue
      // A source whose description could not be read has no tiles yet.
      if (manager._sourceErrored) manager._source?.load?.()
      else if (shownFailedTiles(map, source).length > 0) retryFailedTiles(map, source)
      sharpen(manager)
    }
  })
  const failed = (event: object) => {
    const { sourceId, tile } = event as { sourceId?: string; tile?: unknown }
    if (!sourceId) return
    // Of the archive, not of one tile in an archive that is there.
    if (!tile && isMissingLabelArchive(event)) missing.add(sourceId)
    else again.later()
  }
  // No error tells of them, and one that comes back into view is not read again.
  const settled = () => {
    if (managers().some(([, manager]) => toAsk(manager).length > 0)) again.later()
  }
  map.on('error', failed)
  map.on('idle', settled)
  return () => {
    again.stop()
    map.off('error', failed)
    map.off('idle', settled)
  }
}
