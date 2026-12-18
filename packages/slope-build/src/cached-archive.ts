import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { writeFileAtomic } from './atomic'
import type { Http } from './http'
import type { SourceInfo } from './manifest'

/**
 * One remote PMTiles archive, read tile by tile with range requests, never whole (the Pyrenees
 * archive is 314 GB). Every tile read is kept on disk under `<cacheDir>/<name>/z/x/y.tile`, and a
 * tile the archive does not have as `y.none`, so a second run asks the network for nothing but
 * the ETag. The cache belongs to one ETag: when it changes the cache is deleted.
 */
export interface CachedArchive {
  readonly name: string
  readonly url: string
  /** The source as the manifest records it; undefined until the archive was first used. */
  info(): SourceInfo | undefined
  /** Resolves when the archive exists (a HEAD found it), rejects with the PMTiles 404 message when not. */
  getHeader(): Promise<undefined>
  getZxy(z: number, x: number, y: number, signal?: AbortSignal): Promise<ArrayBuffer | undefined>
  /** Deletes a tile from the disk cache so the next read fetches it again. Returns its path if it was there. */
  evict(z: number, x: number, y: number): string | undefined
}

export interface CachedArchiveOptions {
  name: string
  url: string
  cacheDir: string
  http: Http
}

/** A PMTiles `Source` over range requests that fails if the file changes under it. */
class RangeSource implements Source {
  private readonly url: string
  private readonly http: Http
  private readonly etag: string
  // No parameter properties: node strips types and cannot compile them.
  constructor(url: string, http: Http, etag: string) {
    this.url = url
    this.http = http
    this.etag = etag
  }
  getKey() {
    return this.url
  }
  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    const got = await this.http.range(this.url, offset, length, signal)
    if (got.etag !== this.etag) {
      throw new Error(`${this.url} changed during the build (ETag ${this.etag} then ${got.etag})`)
    }
    return { data: got.data }
  }
}

export function createCachedArchive(options: CachedArchiveOptions): CachedArchive {
  const { name, url, http } = options
  const root = join(options.cacheDir, name)
  let info: SourceInfo | undefined
  let reader: PMTiles | undefined
  let ready: Promise<void> | undefined

  const init = () =>
    (ready ??= (async () => {
      const probe = await http.head(url)
      if (!probe.found) {
        info = { name, url, etag: null, lastModified: null }
        return
      }
      if (!probe.etag) throw new Error(`${url} sent no ETag, so a cache of it cannot be trusted`)
      prepareCache(root, probe.etag, probe.lastModified)
      reader = new PMTiles(new RangeSource(url, http, probe.etag))
      info = { name, url, etag: probe.etag, lastModified: probe.lastModified }
    })().catch((error) => {
      ready = undefined
      throw error
    }))

  const tilePath = (z: number, x: number, y: number) => join(root, String(z), String(x), String(y))

  return {
    name,
    url,
    info: () => info,

    async getHeader() {
      await init()
      if (!reader) throw new Error('Bad response code: 404')
      return undefined
    },

    evict(z, x, y) {
      const file = `${tilePath(z, x, y)}.tile`
      if (!readIfThere(file)) return undefined
      rmSync(file, { force: true })
      return file
    },

    async getZxy(z, x, y, signal) {
      await init()
      if (!reader) return undefined
      const base = tilePath(z, x, y)
      const hit = readIfThere(`${base}.tile`)
      if (hit) return hit
      if (readIfThere(`${base}.none`)) return undefined
      const got = await reader.getZxy(z, x, y, signal)
      mkdirSync(dirname(base), { recursive: true })
      if (!got) {
        writeFileAtomic(`${base}.none`, '')
        return undefined
      }
      writeFileAtomic(`${base}.tile`, new Uint8Array(got.data))
      return got.data
    },
  }
}

/** The bytes of a file as an ArrayBuffer, or undefined when it is not there. */
function readIfThere(path: string): ArrayBuffer | undefined {
  try {
    const bytes = readFileSync(path)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/** Keeps the cache folder when it belongs to this ETag; otherwise empties it and claims it. */
function prepareCache(root: string, etag: string, lastModified: string | null): void {
  const marker = join(root, 'source.json')
  const stored = readIfThere(marker)
  if (stored) {
    const was = JSON.parse(new TextDecoder().decode(stored)) as { etag?: string }
    if (was.etag === etag) return
  }
  rmSync(root, { recursive: true, force: true })
  mkdirSync(root, { recursive: true })
  writeFileAtomic(marker, JSON.stringify({ etag, lastModified }))
}
