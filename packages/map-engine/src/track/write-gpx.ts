/**
 * A GPX 1.1 of our own for a line, for a watch or another app. It holds the line and nothing else:
 * no time, no device, no author, nothing of the file the line may have come from.
 */
import type { TrackLines } from './track-layer'
import { groundElevation } from './uphill'

export const GPX_TYPE = 'application/gpx+xml'
/** About 0.1 m on the ground: finer than any file or terrain the line comes from. */
const PLACE_DECIMALS = 6
const ELEVATION_DECIMALS = 1

/** Into -180 to 180, which is all a GPX takes: a map that has gone round the world gives more. */
const wrapped = (lng: number) =>
  lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180

/** What XML 1.0 cannot hold, not even written as a reference. */
const NOT_XML = /[^\t\n\r\u{20}-\u{d7ff}\u{e000}-\u{fffd}\u{10000}-\u{10ffff}]/gu
const REFERENCES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}
const escapeXml = (text: string) =>
  text.replace(NOT_XML, '').replace(/[&<>"']/g, (c) => REFERENCES[c] as string)

interface Gpx {
  name: string
  description?: string | undefined
  /** One `trkseg` each, so a gap stays a gap. The third number is the elevation, when known. */
  segments: TrackLines
}

export function writeGpx({ name, description, segments }: Gpx): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Ubac" xmlns="http://www.topografix.com/GPX/1/1">',
    '<trk>',
    `<name>${escapeXml(name)}</name>`,
  ]
  if (description) out.push(`<desc>${escapeXml(description)}</desc>`)
  for (const segment of segments) {
    out.push('<trkseg>')
    for (const [lng, lat, raw] of segment) {
      const at = `lat="${lat.toFixed(PLACE_DECIMALS)}" lon="${wrapped(lng).toFixed(PLACE_DECIMALS)}"`
      // A value no ground has, such as -9999, is no elevation. What is left is never big or small
      // enough to be written with an exponent.
      const ele = groundElevation(raw)
      out.push(
        ele === undefined
          ? `<trkpt ${at}/>`
          : `<trkpt ${at}><ele>${Number(ele.toFixed(ELEVATION_DECIMALS))}</ele></trkpt>`,
      )
    }
    out.push('</trkseg>')
  }
  out.push('</trk>', '</gpx>', '')
  return out.join('\n')
}

const NO_NAME = 'ubac-line'
/** Characters: at 4 bytes each at most, under the 255 bytes of a file name. */
const MAX_FILE_NAME = 60
/** Device names on Windows, with any ending. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

/** A name for the file that Windows, iOS and Android all take. */
export function gpxFileName(name: string | null): string {
  const clean = (name ?? '')
    // Separators and wildcards, and control or invisible characters such as the ones that turn
    // text right to left.
    .replace(/[\\/:*?"<>|]|\p{C}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.gpx$/i, '')
  const base = Array.from(clean)
    .slice(0, MAX_FILE_NAME)
    .join('')
    // No leading dot, which hides a file, and no trailing one, which Windows drops.
    .replace(/^[. ]+|[. ]+$/g, '')
  if (!base) return `${NO_NAME}.gpx`
  return `${RESERVED.test(base) ? 'ubac-' : ''}${base}.gpx`
}
