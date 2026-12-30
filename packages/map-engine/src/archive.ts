import { PMTiles, SharedPromiseCache, type Source } from 'pmtiles'
import { isNotFound } from './slope/not-found'

/**
 * What PMTiles keeps of an archive (its header and directories), without the reads that failed.
 * PMTiles keeps those too, so ground whose index was asked for with no connection would be missing
 * until the page is loaded again. An archive that does not exist is not asked for twice: that is a
 * 404 to its header, whose key is the address alone. A directory's key goes on after a `|`.
 */
class Kept<V extends { data: Promise<unknown> }> extends Map<string, V> {
  override set(key: string, value: V) {
    value.data.catch((error: unknown) => {
      if (this.get(key) === value && (key.includes('|') || !isNotFound(error))) this.delete(key)
    })
    return super.set(key, value)
  }
}

/** Opens an archive by its address or source. The one place that does, for the app. */
export function openArchive(source: string | Source): PMTiles {
  const cache = new SharedPromiseCache()
  cache.cache = new Kept()
  return new PMTiles(source, cache)
}
