import { type FileHandle, open } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream'
import type { Plugin } from 'vite'

// Archives sit directly in the folder; no slashes, no leading dot, nothing else gets served.
const ARCHIVE_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.pmtiles$/

export interface ByteRange {
  start: number
  end: number
}

/**
 * Reads a `Range` header for a file of `size` bytes (RFC 9110, section 14). Returns null when the
 * header is absent, malformed or asks for several ranges: the caller then sends the whole file,
 * which the RFC allows. An end past the file is clamped, as the pmtiles client asks for 16 KB.
 */
export function parseRange(
  header: string | undefined,
  size: number,
): ByteRange | 'unsatisfiable' | null {
  const match = header?.match(/^bytes=\s*(\d*)\s*-\s*(\d*)\s*$/)
  if (!match) return null
  const [, first, last] = match
  if (first === '' && last === '') return null
  if (first === '') {
    const suffix = Number(last)
    if (suffix === 0 || size === 0) return 'unsatisfiable'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(first)
  const end = last === '' ? Number.POSITIVE_INFINITY : Number(last)
  if (end < start) return null
  if (start >= size) return 'unsatisfiable'
  return { start, end: Math.min(end, size - 1) }
}

/** The file a `<prefix><name>.pmtiles` URL points to inside `dir`, or null. */
export function archivePath(dir: string, url: string, prefix = '/slope-data/'): string | null {
  const path = url.split('?', 1)[0] ?? ''
  if (!path.startsWith(prefix)) return null
  let name: string
  try {
    name = decodeURIComponent(path.slice(prefix.length))
  } catch {
    return null
  }
  return ARCHIVE_NAME.test(name) ? join(dir, name) : null
}

function send(res: ServerResponse, status: number, headers: Record<string, string> = {}) {
  res.writeHead(status, headers)
  res.end()
}

async function serve(dir: string, prefix: string, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { Allow: 'GET, HEAD' })

  const file = archivePath(dir, req.url ?? '', prefix)
  // One handle for stat and stream, so a rebuild between the two cannot mix two archives.
  let handle: FileHandle
  try {
    if (!file) return send(res, 404)
    handle = await open(file, 'r')
  } catch {
    return send(res, 404)
  }
  let streaming = false
  try {
    const stats = await handle.stat()
    if (!stats.isFile()) return send(res, 404)

    const size = stats.size
    // Strong validators: the pmtiles client checks the ETag to notice a rebuilt archive.
    const etag = `"${size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`
    const lastModified = stats.mtime.toUTCString()
    const headers: Record<string, string> = {
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
      'Content-Type': 'application/octet-stream',
      ETag: etag,
      'Last-Modified': lastModified,
    }

    // A stale If-Range means the client holds another version: send the whole file instead.
    const ifRange = req.headers['if-range']
    const rangeHeader =
      !ifRange || ifRange === etag || ifRange === lastModified ? req.headers.range : undefined
    const range = parseRange(rangeHeader, size)
    if (range === 'unsatisfiable')
      return send(res, 416, { ...headers, 'Content-Range': `bytes */${size}` })

    const { start, end } = range ?? { start: 0, end: size - 1 }
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
    headers['Content-Length'] = String(size === 0 ? 0 : end - start + 1)
    res.writeHead(range ? 206 : 200, headers)
    if (req.method === 'HEAD' || size === 0) return res.end()
    // pipeline, not pipe: it destroys the stream, and so closes the handle, when the client
    // aborts. A handle left open blocks the rename of a rebuilt archive on Windows.
    streaming = true
    pipeline(handle.createReadStream({ start, end }), res, () => {})
  } finally {
    if (!streaming) await handle.close()
  }
}

export interface ArchiveDataOptions {
  /** Plugin name, unique in a Vite config. */
  name: string
  /** URL prefix with both slashes, for example `/slope-data/`. */
  prefix: string
  /** Folder to serve. Unset means the environment variable, then `defaultDir`. */
  dir?: string
  /** Environment variable that names the folder. */
  envVar: string
  defaultDir: string
}

/**
 * Serves the `*.pmtiles` files of a folder at `prefix` with range requests, in `vite` and
 * `vite preview`. Used for the slope, the label and the forest archives.
 */
export function archiveData(options: ArchiveDataOptions): Plugin {
  const { prefix } = options
  const dir = resolve(options.dir ?? (process.env[options.envVar] || options.defaultDir))
  const handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith(prefix)) return next()
    serve(dir, prefix, req, res).catch(() => {
      if (res.headersSent) res.destroy()
      else send(res, 500)
    })
  }
  return {
    name: options.name,
    // Added directly, not returned, so it runs before Vite's own static and SPA fallback.
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}

/** The slope archives at `/slope-data/`, from `UBAC_SLOPE_DIR` (default `~/ubac-data/slope`). */
export function slopeData(options: { dir?: string } = {}): Plugin {
  return archiveData({
    name: 'ubac-slope-data',
    prefix: '/slope-data/',
    envVar: 'UBAC_SLOPE_DIR',
    defaultDir: join(homedir(), 'ubac-data', 'slope'),
    ...options,
  })
}

/**
 * The label archives (`basemap.pmtiles`, `ubac-muntanya-<region>.pmtiles`) at `/basemap-data/`,
 * from `UBAC_BASEMAP_DIR` (default `~/ubac-data/basemap`, where `pnpm basemap:*` writes them).
 */
export function basemapData(options: { dir?: string } = {}): Plugin {
  return archiveData({
    name: 'ubac-basemap-data',
    prefix: '/basemap-data/',
    envVar: 'UBAC_BASEMAP_DIR',
    defaultDir: join(homedir(), 'ubac-data', 'basemap'),
    ...options,
  })
}

/**
 * The forest and water archives of the winter map (`forest-<region>.pmtiles`) at `/forest-data/`,
 * from `UBAC_FOREST_DIR` (default `~/ubac-data/forest`, where `scripts/forest_tiles.py` writes).
 */
export function forestData(options: { dir?: string } = {}): Plugin {
  return archiveData({
    name: 'ubac-forest-data',
    prefix: '/forest-data/',
    envVar: 'UBAC_FOREST_DIR',
    defaultDir: join(homedir(), 'ubac-data', 'forest'),
    ...options,
  })
}
