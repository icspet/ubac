import { describe, expect, it } from 'vitest'
import { GpxError, type GpxErrorReason, MAX_GPX_BYTES, MAX_GPX_POINTS, parseGpx } from './parse-gpx'

const gpx = (body: string, attrs = 'version="1.1"') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx ${attrs}>${body}</gpx>`
const pt = (lat: number, lon: number, extra = '', tag = 'trkpt') =>
  `<${tag} lat="${lat}" lon="${lon}">${extra}</${tag}>`
const seg = (...points: string[]) => `<trkseg>${points.join('')}</trkseg>`
const trk = (...parts: string[]) => `<trk>${parts.join('')}</trk>`
const line = trk(seg(pt(42.6, 0.6), pt(42.61, 0.61)))

function reasonOf(text: string): GpxErrorReason | 'parsed' {
  try {
    parseGpx(text)
    return 'parsed'
  } catch (error) {
    if (error instanceof GpxError) return error.reason
    throw error
  }
}

describe('parseGpx: what it reads', () => {
  it('reads several tracks and segments, in order', () => {
    const track = parseGpx(
      gpx(
        trk(
          '<name>Saturday</name>',
          seg(pt(42.1, 0.1, '<ele>2000.5</ele>'), pt(42.2, 0.2, '<ele>1900</ele>')),
          seg(pt(42.3, 0.3), pt(42.4, 0.4)),
        ) + trk('<name>Sunday</name>', seg(pt(43.1, 1.1), pt(43.2, 1.2))),
      ),
    )
    expect(track.name).toBe('Saturday')
    expect(track.segments).toHaveLength(3)
    expect(track.segments[0]).toEqual([
      { lng: 0.1, lat: 42.1, ele: 2000.5 },
      { lng: 0.2, lat: 42.2, ele: 1900 },
    ])
    expect(track.segments[2]?.[1]).toEqual({ lng: 1.2, lat: 43.2 })
  })

  it('reads GPX 1.0, and the name of the track, not of the file', () => {
    const track = parseGpx(
      gpx(`<name>File name</name><author>Someone</author>${line}`, 'version="1.0"'),
    )
    expect(track.name).toBeNull()
    expect(track.segments).toHaveLength(1)
  })

  it('reads routes when there are no tracks', () => {
    const track = parseGpx(
      gpx(
        `<rte><name>Plan</name>${pt(1, 2, '', 'rtept')}${pt(3, 4, '', 'rtept')}</rte>` +
          `<rte>${pt(5, 6, '', 'rtept')}${pt(7, 8, '', 'rtept')}</rte>`,
      ),
    )
    expect(track.name).toBe('Plan')
    expect(track.segments).toHaveLength(2)
  })

  it('draws the tracks and leaves the routes when a file has both', () => {
    const track = parseGpx(
      gpx(`<rte><name>Plan</name>${pt(1, 2, '', 'rtept')}${pt(3, 4, '', 'rtept')}</rte>${line}`),
    )
    expect(track.segments).toEqual([
      [
        { lng: 0.6, lat: 42.6 },
        { lng: 0.61, lat: 42.61 },
      ],
    ])
    expect(track.name).toBeNull()
  })

  it('accepts namespace prefixes, single quotes, self-closed points and unknown extensions', () => {
    const track = parseGpx(
      '<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:trkseg>' +
        "<g:trkpt lon='0.5' lat='42.5' />" +
        '<g:trkpt lat="42.6" lon="0.6"><g:extensions><x:hr a="<>">140</x:hr>' +
        '<x:ele>9999</x:ele><x:name>no</x:name></g:extensions></g:trkpt>' +
        '</g:trkseg></g:trk></g:gpx>',
    )
    expect(track).toEqual({
      name: null,
      segments: [
        [
          { lng: 0.5, lat: 42.5 },
          { lng: 0.6, lat: 42.6 },
        ],
      ],
    })
  })

  it('reads CDATA, skips comments and decodes the five XML and the numeric entities', () => {
    const track = parseGpx(
      gpx(
        `<!-- <trk><trkseg>${pt(1, 1)}</trkseg></trk> -->` +
          trk(
            '<name><![CDATA[<b>a</b> ]]>&amp;&lt;&gt;&quot;&apos;&#65;&#x42; <!-- no -->z</name>',
            seg(pt(42.6, 0.6, '<ele><![CDATA[12]]></ele>'), pt(42.61, 0.61)),
          ),
      ),
    )
    expect(track.name).toBe(`<b>a</b> &<>"'AB z`)
    expect(track.segments).toHaveLength(1)
    expect(track.segments[0]?.[0]?.ele).toBe(12)
  })

  it('cuts a very long name', () => {
    const track = parseGpx(gpx(trk(`<name>${'x'.repeat(100_000)}</name>`, seg(pt(1, 1), pt(2, 2)))))
    expect(track.name?.length).toBeLessThanOrEqual(200)
  })

  it('never expands an entity the file declares', () => {
    const external = parseGpx(
      `<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///etc/passwd">]>` +
        `<gpx><trk><name>a &x; b</name>${seg(pt(1, 1), pt(2, 2))}</trk></gpx>`,
    )
    expect(external.name).toBe('a &x; b')
    let dtd = '<!ENTITY a0 "lollollollollollol">'
    for (let i = 1; i < 10; i++) dtd += `<!ENTITY a${i} "${`&a${i - 1};`.repeat(10)}">`
    const bomb = parseGpx(
      `<!DOCTYPE gpx [<!-- ]> --> ${dtd} <!ENTITY q "]>">]>` +
        `<gpx><trk><name>&a9;</name>${seg(pt(1, 1), pt(2, 2))}</trk></gpx>`,
    )
    expect(bomb.name).toBe('&a9;')
  })

  it('skips points without a valid position and reads a bad elevation as absent', () => {
    const track = parseGpx(
      gpx(
        trk(
          seg(
            '<trkpt lat="91" lon="0"/>',
            '<trkpt lat="1" lon="181"/>',
            '<trkpt lat="" lon="1"/>',
            '<trkpt lat="x" lon="1"/>',
            '<trkpt lon="1"/>',
            pt(1, 1, '<ele></ele>'),
            pt(2, 2, '<ele>high</ele>'),
            pt(3, 3, '<ele>Infinity</ele>'),
          ),
        ),
      ),
    )
    expect(track.segments).toEqual([
      [
        { lng: 1, lat: 1 },
        { lng: 2, lat: 2 },
        { lng: 3, lat: 3 },
      ],
    ])
  })

  it('drops a segment of one point', () => {
    const track = parseGpx(gpx(trk(seg(pt(1, 1)), seg(pt(2, 2), pt(3, 3)))))
    expect(track.segments).toHaveLength(1)
  })
})

describe('parseGpx: what it refuses', () => {
  it.each([
    ['an empty file', ''],
    ['only blanks', '   \n'],
    ['plain text', 'lat,lon\n1,2\n'],
    ['other XML', `<kml>${line}</kml>`],
    ['HTML', '<!DOCTYPE html><html><body><gpx></gpx></body></html>'],
    ['a truncated file', gpx(line).slice(0, -20)],
    ['a file without </gpx>', gpx(line).replace('</gpx>', '')],
    ['an open comment', `${gpx(line).replace('</gpx>', '')}<!-- </gpx>`],
    ['an open quote', '<gpx a="></gpx>'],
    ['tags that do not match', '<gpx><trk></gpx></trk>'],
    ['deep nesting', `<gpx>${'<a>'.repeat(5000)}${'</a>'.repeat(5000)}</gpx>`],
  ])('says %s is not a GPX', (_, text) => {
    expect(reasonOf(text)).toBe('not-gpx')
  })

  it.each([
    ['waypoints only', gpx(pt(1, 1, '', 'wpt') + pt(2, 2, '', 'wpt'))],
    ['an empty gpx', '<gpx/>'],
    ['one point', gpx(trk(seg(pt(1, 1))))],
  ])('says %s has no line', (_, text) => {
    expect(reasonOf(text)).toBe('no-line')
  })

  it('says a line of more than 200,000 points is too large', () => {
    expect(MAX_GPX_POINTS).toBe(200_000)
    const points = '<trkpt lat="1" lon="1"/>'.repeat(MAX_GPX_POINTS + 1)
    expect(reasonOf(gpx(trk(seg(points))))).toBe('too-large')
  }, 30_000)

  it('does not repeat anything from the file in the error', () => {
    expect(() => parseGpx('<secretname></secretname>')).toThrow(/^not-gpx$/)
  })
})

/**
 * Hostile files at the size limit. A scanner that backtracks takes minutes on these; one pass
 * takes well under the bound, which is loose for a busy CI core.
 */
describe('parseGpx: hostile files near 20 MB', () => {
  const fill = (unit: string) => unit.repeat(Math.floor((MAX_GPX_BYTES - 1000) / unit.length))
  const inName = (body: string) => gpx(trk(`<name>${body}</name>`, seg(pt(1, 1), pt(2, 2))))

  it.each([
    ['unclosed tags', () => fill('<')],
    ['one long tag name', () => `<gpx><${fill('a')}></gpx>`],
    ['attributes without values', () => `<gpx ${fill('a ')}></gpx>`],
    ['one attribute run without =', () => `<gpx ${fill('a')}></gpx>`],
    ['many comment openers', () => `<gpx>${fill('<!--')}`],
    ['a DOCTYPE of brackets and quotes', () => `<!DOCTYPE gpx [${fill('["x"')}`],
    ['a DOCTYPE of comments', () => `<!DOCTYPE gpx [${fill('<!---->')}]><gpx></gpx>`],
    ['unfinished entities', () => inName(fill('&#1'))],
    ['a name split by comments', () => inName(fill('a<!---->'))],
    ['a long latitude', () => `<gpx><trk><trkseg><trkpt lat="${fill('1')}x" lon="1"/>`],
  ])(
    'finishes on %s',
    (_, make) => {
      const text = make()
      const start = performance.now()
      reasonOf(text)
      expect(performance.now() - start).toBeLessThan(4000)
    },
    30_000,
  )
})
