import { GpxError, MAX_GPX_BYTES, parseGpx } from '@ubac/map-engine/parse-gpx'
import type { TrackPosition } from '@ubac/map-engine/track'
import { uphillBearing } from '@ubac/map-engine/uphill'
import type { ReadReply } from './trackCode'

/**
 * Reads one GPX file off the main thread. Every error is turned into a reason here: an error
 * left to escape would be printed to the console, with whatever it quotes from the file.
 */
self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  let reply: ReadReply
  try {
    if (file.size > MAX_GPX_BYTES) throw new GpxError('too-large')
    const { name, segments } = parseGpx(await file.text())
    const lines = segments.map((s) =>
      s.map((p): TrackPosition => (p.ele === undefined ? [p.lng, p.lat] : [p.lng, p.lat, p.ele])),
    )
    reply = { ok: true, track: { name, lines, uphill: uphillBearing(segments) } }
  } catch (error) {
    reply = { ok: false, reason: error instanceof GpxError ? error.reason : 'unreadable' }
  }
  self.postMessage(reply)
}
