import { decodeImage, encodePng } from '@ubac/map-engine/browser-image'
import { createDemSource, type DemData } from '@ubac/map-engine/dem-source'
import { createPointReader, lngLatToTilePixel, READOUT_ZOOM } from '@ubac/map-engine/point'
import { buildProfile, type Trim, terrainSegments } from '@ubac/map-engine/profile'
import type { TrackLines } from '@ubac/map-engine/track'
import { writeGpx } from '@ubac/map-engine/write-gpx'
import type { ExportReply, ExportRequest, ProfileReply, ProfileRequest } from './useLineProfile'

/**
 * Reads the terrain under a line off the main thread, with the point card's reader, and keeps it
 * for the next trim. Nothing is logged: an error may quote the places of the line.
 */
const dem = createDemSource({ decodeImage, encodePng })
/** Tiles that failed in this build: asked again only by the next one, not by every point. */
const broken = new Set<string>()
let failed = false
/** Counts every failed tile, so a point knows if one of its own was missing. */
let failures = 0
/** The line's tiles as downloaded, for the next trim. */
const kept = new Map<string, DemData | undefined>()
/** DEM tiles served by the coarser planet archive. */
const coarseTiles = new Set<string>()

const noted = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work
  } catch (error) {
    // The reader turns it into "no data"; the panel has to say the two apart.
    failed = true
    failures++
    throw error
  }
}

const reader = createPointReader({
  dem: {
    getDemData: async (tile, signal) => {
      const key = `${tile.x}/${tile.y}`
      if (kept.has(key)) return kept.get(key)
      if (broken.has(key)) {
        failures++
        throw new Error('tile failed')
      }
      const data = await noted(dem.getDemData(tile, signal)).catch((error: unknown) => {
        broken.add(key)
        throw error
      })
      if (data?.source === 'planet-overscaled') coarseTiles.add(key)
      kept.set(key, data)
      return data
    },
  },
  decodeImage: (bytes) => noted(decodeImage(bytes)),
})

let lines: TrackLines = []
let running: AbortController | undefined

async function readWhole(lng: number, lat: number, signal?: AbortSignal) {
  const before = failures
  const reading = await reader(lng, lat, signal)
  // At a tile's edge the reader stands a flat step in for a neighbour that failed.
  return failures > before ? undefined : reading
}

/** The GPX is written here too: a long line is a lot of text. */
async function exportGpx({ gpx: { name, description }, trim }: ExportRequest) {
  const before = failures
  let reply: ExportReply
  try {
    const signal = new AbortController().signal
    const segments = await terrainSegments(lines, trim, readWhole, signal)
    const text = writeGpx({ name, description, segments })
    reply = { text, partial: failures > before }
  } catch {
    reply = { text: null, partial: false }
  }
  self.postMessage(reply)
}

async function build(id: number, trim: Trim) {
  running?.abort()
  const abort = new AbortController()
  running = abort
  // A newer line may already be waiting: it cancels this one before any work.
  await new Promise((resolve) => setTimeout(resolve))
  if (abort.signal.aborted) return
  // The bytes kept may be what could not be decoded.
  if (failed) kept.clear()
  // What failed stays said until it is read.
  failed = false
  broken.clear()
  let coarse = false
  const read = async (lng: number, lat: number, signal?: AbortSignal) => {
    const reading = await readWhole(lng, lat, signal)
    if (!reading) return undefined
    const tile = lngLatToTilePixel(lng, lat, READOUT_ZOOM)?.tile
    if (tile && coarseTiles.has(`${tile.x}/${tile.y}`)) coarse = true
    return reading
  }
  let reply: ProfileReply
  try {
    const profile = await buildProfile(lines, trim, read, abort.signal)
    reply = { id, ok: true, profile, failed, coarse }
  } catch {
    if (abort.signal.aborted) return
    reply = { id, ok: false }
  }
  self.postMessage(reply)
}

self.onmessage = ({ data }: MessageEvent<ProfileRequest>) => {
  if ('lines' in data) lines = data.lines
  else if ('gpx' in data) void exportGpx(data)
  else void build(data.id, data.trim)
}
