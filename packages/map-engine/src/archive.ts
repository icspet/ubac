import { PMTiles, SharedPromiseCache, type Source } from 'pmtiles'
import { isNotFound } from './slope/not-found'

/**
 * What PMTiles keeps of an archive, without the reads that failed. PMTiles keeps those too, so
 * ground whose index was asked for with no connection would be missing until the page is loaded
 * again.
 */
class Kept<V> extends Map<string, V> {
  readonly #readOf: (value: V) => Promise<unknown>
  readonly #stays: (key: string, error: unknown) => boolean

  constructor(
    readOf: (value: V) => Promise<unknown>,
    stays: (key: string, error: unknown) => boolean = () => false,
  ) {
    super()
    this.#readOf = readOf
    this.#stays = stays
  }

  override set(key: string, value: V) {
    this.#readOf(value).catch((error: unknown) => {
      if (this.get(key) === value && !this.#stays(key, error)) this.delete(key)
    })
    return super.set(key, value)
  }
}

/** Opens an archive by its address or source. The one place that does, for the app. */
export function openArchive(source: string | Source): PMTiles {
  const cache = new SharedPromiseCache()
  cache.cache = new Kept(
    ({ data }) => data,
    // An archive that does not exist is not asked for twice: that is a 404 to its header, whose key
    // is the address alone. A directory's key goes on after a `|`.
    (key, error) => !key.includes('|') && isNotFound(error),
  )
  // The reads of a new header, once the file has changed.
  cache.invalidations = new Kept((read) => read)
  return new PMTiles(source, cache)
}
