import { decodeImage, encodePng } from '@ubac/map-engine/browser-image'
import { createDemSource } from '@ubac/map-engine/dem-source'
import { createPointReader, lngLatToTilePixel, READOUT_ZOOM } from '@ubac/map-engine/point'
import { buildProfile, type Trim } from '@ubac/map-engine/profile'
import type { TrackLines } from '@ubac/map-engine/track'
import type { ProfileReply, ProfileRequest } from './useLineProfile'

/**
 * Reads the terrain under a line off the main thread, with the point card's reader, and keeps it
 * for the next trim. Nothing is logged: an error may quote the places of the line.
 */
const dem = createDemSource({ decodeImage, encodePng })
/** Tiles that failed in this build: asked again only by the next one, not by every point. */
const broken = new Set<string>()
let failed = false
/** DEM tiles served by the coarser planet archive. */
const coarseTiles = new Set<string>()

const noted = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work
  } catch (error) {
    // The reader turns it into "no data"; the panel has to say the two apart.
    failed = true
    throw error
  }
}

const reader = createPointReader({
  dem: {
    getDemData: async (tile, signal) => {
      const key = `${tile.x}/${tile.y}`
      if (broken.has(key)) throw new Error('tile failed')
      const data = await noted(dem.getDemData(tile, signal)).catch((error: unknown) => {
        broken.add(key)
        throw error
      })
      if (data?.source === 'planet-overscaled') coarseTiles.add(key)
      return data
    },
  },
  decodeImage: (bytes) => noted(decodeImage(bytes)),
})

let lines: TrackLines = []
let running: AbortController | undefined

async function build(id: number, trim: Trim) {
  running?.abort()
  const abort = new AbortController()
  running = abort
  // What failed stays said until it is read.
  failed = false
  broken.clear()
  let coarse = false
  const read = async (lng: number, lat: number, signal?: AbortSignal) => {
    const reading = await reader(lng, lat, signal)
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
  else void build(data.id, data.trim)
}
