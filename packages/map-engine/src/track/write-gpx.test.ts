import { describe, expect, it } from 'vitest'
import { parseGpx } from './parse-gpx'
import type { TrackLines } from './track-layer'
import { gpxFileName, writeGpx } from './write-gpx'

// Every line here is invented.
const LINE: TrackLines = [
  [
    [0.6561234567, 42.6311234567, 3000.04],
    [0.657, 42.632],
  ],
  [
    [0.66, 42.64, 0],
    [0.661, 42.641, -12.26],
  ],
]

describe('writeGpx', () => {
  it('is read back by our own reader: two segments stay two, a missing elevation stays missing', () => {
    const track = parseGpx(writeGpx({ name: 'Saturday couloir', segments: LINE }))
    expect(track.name).toBe('Saturday couloir')
    expect(track.segments).toEqual([
      [
        { lng: 0.656123, lat: 42.631123, ele: 3000 },
        { lng: 0.657, lat: 42.632 },
      ],
      [
        { lng: 0.66, lat: 42.64, ele: 0 },
        { lng: 0.661, lat: 42.641, ele: -12.3 },
      ],
    ])
  })

  it('writes GPX 1.1 with one track, Ubac as creator, and no personal data or time', () => {
    const text = writeGpx({ name: 'A', segments: LINE })
    expect(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(text).toContain(
      '<gpx version="1.1" creator="Ubac" xmlns="http://www.topografix.com/GPX/1/1">',
    )
    expect(text.match(/<trk>/g)).toHaveLength(1)
    expect(text.match(/<trkseg>/g)).toHaveLength(2)
    expect(text).not.toMatch(/<(time|metadata|author|extensions|desc)\b/)
  })

  it('escapes the name and the description, and drops what XML cannot hold', () => {
    const name = `<a href="x">&'b'</a> ]]>`
    const text = writeGpx({
      name: `${name}\u0001\ud800\uffff`,
      description: 'R&D <sketch>',
      segments: LINE,
    })
    expect(parseGpx(text).name).toBe(name)
    expect(text).toContain('<desc>R&amp;D &lt;sketch&gt;</desc>')
    expect(text).not.toContain('<a href')
    expect(text).not.toContain('\u0001')
    expect(text).not.toContain('\ud800')
    expect(text).not.toContain('\uffff')
  })

  it('writes no elevation that no ground has, and no number with an exponent', () => {
    const elevations = [-9999, 1e22, -1e22, Number.NaN, Number.POSITIVE_INFINITY, 1e-7, -0.04, 0]
    const text = writeGpx({
      name: 'A',
      segments: [elevations.map((ele): [number, number, number] => [1e-7, -1e-7, ele])],
    })
    const written = parseGpx(text).segments[0]?.map((p) => p.ele)
    expect(written).toEqual([undefined, undefined, undefined, undefined, undefined, 0, 0, 0])
    expect(text).not.toMatch(/(lat|lon)="[^"]*e|<ele>[^<]*e/)
    expect(text).not.toContain('<ele>-0</ele>')
  })

  it('wraps a longitude from another turn of the world into -180 to 180', () => {
    const lines: TrackLines = [
      [
        [190, 10],
        [-190, 10],
        [540.5, 10],
        [180, 10],
        [-180, 10],
      ],
    ]
    const track = parseGpx(writeGpx({ name: 'A', segments: lines }))
    expect(track.segments[0]?.map((p) => p.lng)).toEqual([-170, 170, -179.5, 180, -180])
  })

  it('keeps emoji and other languages in the name', () => {
    const name = 'Couloir nord 🏔 Besiberri à côté'
    expect(parseGpx(writeGpx({ name, segments: LINE })).name).toBe(name)
  })
})

describe('gpxFileName', () => {
  it('takes the name of the line', () => {
    expect(gpxFileName('Saturday couloir')).toBe('Saturday couloir.gpx')
    expect(gpxFileName('Cara nord, Aneto (3.404 m)')).toBe('Cara nord, Aneto (3.404 m).gpx')
  })

  it('has a name when the line has none', () => {
    for (const name of [null, '', '   ', '...', '///', '\u0000']) {
      expect(gpxFileName(name)).toBe('ubac-line.gpx')
    }
  })

  it('leaves out what Windows, iOS and Android do not take', () => {
    expect(gpxFileName('a/b\\c:d*e?f"g<h>i|j\tk\nl\u202Em')).toBe('a b c d e f g h i j k l m.gpx')
    expect(gpxFileName('..\\..\\secret. ')).toBe('secret.gpx')
    expect(gpxFileName('.hidden')).toBe('hidden.gpx')
  })

  it('steps around the names Windows keeps for itself', () => {
    expect(gpxFileName('CON')).toBe('ubac-CON.gpx')
    expect(gpxFileName('lpt1.backup')).toBe('ubac-lpt1.backup.gpx')
    expect(gpxFileName('Console')).toBe('Console.gpx')
  })

  it('does not double the ending', () => {
    expect(gpxFileName('descent.GPX')).toBe('descent.gpx')
  })

  it('stays within what a file system takes, without cutting a character in two', () => {
    const file = gpxFileName('🏔'.repeat(200))
    expect(new TextEncoder().encode(file).length).toBeLessThanOrEqual(255)
    expect(file).toBe(`${'🏔'.repeat(60)}.gpx`)
  })
})
