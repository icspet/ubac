import { describe, expect, it } from 'vitest'
import { metresBetween } from './line'
import {
  cleanName,
  LINK_MAX_DEVIATION,
  LINK_MAX_LENGTH,
  LINK_MAX_METRES,
  LINK_MAX_NAME,
  LINK_MAX_PARTS,
  LINK_MAX_POINTS,
  prepareLink,
  readLink,
} from './link'
import type { TrackLines, TrackPosition } from './track-layer'

const BASE = 'https://ubac.example/'
/** Invented ground, by the Aneto. */
const START: [number, number] = [0.65, 42.63]
const LAT_M = 111_195
const lngM = LAT_M * Math.cos((START[1] * Math.PI) / 180)
const at = (east: number, north: number): TrackPosition => [
  START[0] + east / lngM,
  START[1] + north / LAT_M,
]

/** Switchbacks climbing north: `legs` legs `width` m wide, a point every `spacing` m, with noise. */
function zigzags(legs: number, width = 120, spacing = 10, noise = 2): TrackPosition[] {
  let seed = 7
  const random = () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647 - 0.5
  }
  const out: TrackPosition[] = []
  const steps = Math.ceil(width / spacing)
  for (let leg = 0; leg < legs; leg++) {
    for (let i = 0; i < steps; i++) {
      const x = leg % 2 ? width - i * spacing : i * spacing
      out.push(at(x + noise * random(), leg * 40 + (i * 40) / steps + noise * random()))
    }
  }
  return out
}

const made = (lines: TrackLines, name?: string, more = {}) =>
  prepareLink({ lines, drawn: false, paths: false, ...more }, BASE)(name)
const link = (lines: TrackLines, name?: string, more = {}) => made(lines, name, more).url
const payload = (url: string) => url.slice(url.indexOf('#line=') + 6)
const read = (url: string | null) => {
  const line = url === null ? null : readLink(payload(url))
  if (!line) throw new Error('no line')
  return line
}

/** Metres from a point to the nearest place of a line. */
function away(p: TrackPosition, line: TrackPosition[]): number {
  const flat = (q: TrackPosition) => [(q[0] - p[0]) * lngM, (q[1] - p[1]) * LAT_M] as const
  let best = Number.POSITIVE_INFINITY
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = flat(line[i - 1] as TrackPosition)
    const [bx, by] = flat(line[i] as TrackPosition)
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}

/** The furthest either line gets from the other, sampled every 10 m or less. */
function deviation(a: TrackPosition[], b: TrackPosition[]): number {
  let worst = 0
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    for (let i = 1; i < from.length; i++) {
      const [p, q] = [from[i - 1] as TrackPosition, from[i] as TrackPosition]
      const pieces = Math.max(1, Math.ceil(metresBetween(p, q) / 10))
      for (let k = 0; k <= pieces; k++) {
        const t = k / pieces
        const s: TrackPosition = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
        worst = Math.max(worst, away(s, to))
      }
    }
  }
  return worst
}

describe('a link with a line', () => {
  it('goes in the fragment of the address it is given, and nowhere else', () => {
    const url = link([[at(0, 0), at(100, 100)]]) as string
    expect(url.startsWith(`${BASE}#line=`)).toBe(true)
    expect(payload(url)).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(url).not.toContain('?')
  })

  it('brings back every segment at about a metre, with no elevation', () => {
    const lines: TrackLines = [
      [
        [0.65, 42.63, 2400],
        [0.651234, 42.631234, 2500],
      ],
      [
        [0.66, 42.64],
        [0.66, 42.65],
      ],
      // Under zero both ways.
      [
        [0.001, 0.002],
        [-0.001, -0.002],
      ],
    ]
    const got = read(link(lines))
    expect(got.lines).toHaveLength(3)
    for (const [i, segment] of got.lines.entries()) {
      expect(segment).toHaveLength(lines[i]?.length ?? 0)
      for (const [k, p] of segment.entries()) {
        expect(p).toHaveLength(2)
        expect(p[0]).toBeCloseTo(lines[i]?.[k]?.[0] ?? 9, 5)
        expect(p[1]).toBeCloseTo(lines[i]?.[k]?.[1] ?? 9, 5)
      }
    }
    expect(got).toMatchObject({ name: null, drawn: false, paths: false })
    expect(got.dashes).toBeUndefined()
  })

  it('carries the two flags and the dashed stretches', () => {
    const line = [at(0, 0), at(100, 0), at(100, 100), at(200, 100), at(200, 200)]
    const got = read(
      link([line], undefined, {
        drawn: true,
        paths: true,
        straight: [[line[1], line[2], line[3]]],
      }),
    )
    expect(got).toMatchObject({ drawn: true, paths: true })
    expect(got.lines).toHaveLength(1)
    expect(got.lines[0]).toHaveLength(line.length)
    expect(got.dashes?.solid.map((p) => p.length)).toEqual([2, 2])
    expect(got.dashes?.straight.map((p) => p.length)).toEqual([3])
  })

  it('carries a name only when one is given, as clean text of a limited length', () => {
    const line = [[at(0, 0), at(100, 100)]]
    expect(read(link(line)).name).toBeNull()
    expect(read(link(line, '  ')).name).toBeNull()
    expect(read(link(line, 'Tuca <b>nord</b>')).name).toBe('Tuca <b>nord</b>')
    expect(read(link(line, 'x'.repeat(500))).name).toHaveLength(LINK_MAX_NAME)
    expect(cleanName('a\u202eb\u2066c\u200bd\u0007e\nf g\ud800h')).toBe('abcde f gh')
  })

  it.each([
    ['2 km', 12],
    ['10 km', 70],
    ['30 km', 210],
  ])(
    'keeps zigzags of %s within the tolerance and the length',
    (_, legs) => {
      const line = zigzags(legs)
      const url = link([line], 'n'.repeat(LINK_MAX_NAME)) as string
      expect(url.length).toBeLessThanOrEqual(LINK_MAX_LENGTH)
      const got = read(url).lines[0] as TrackPosition[]
      const worst = deviation(line, got)
      expect(worst).toBeLessThanOrEqual(LINK_MAX_DEVIATION)
      // The measure compares every point with every stretch: slow on a busy machine.
    },
    60_000,
  )

  it('leaves a short line point for point', () => {
    const line = zigzags(4)
    expect(deviation(line, read(link([line])).lines[0] as TrackPosition[])).toBeLessThan(1)
  })

  it('makes no link for a line that would have to move more than the tolerance', () => {
    expect(link([zigzags(900, 120, 30)])).toBeNull()
  })

  it('makes no link for more segments than a link takes, or for no line', () => {
    const many = Array.from({ length: LINK_MAX_PARTS + 1 }, (_, i) => [at(0, i), at(9, i)])
    expect(link(many)).toBeNull()
    expect(link([])).toBeNull()
    expect(link([[at(0, 0)]])).toBeNull()
  })

  it('makes no link across the far side of the world, and does not fail there', () => {
    const line: TrackPosition[] = [
      [179.999, 10],
      [-179.999, 10.001],
    ]
    expect(made([line])).toEqual({ url: null, tooLong: true })
  })

  it('says when points were left out to fit, and keeps saying it', () => {
    const short = [zigzags(4)]
    expect(made(short)).toMatchObject({ simplified: false })
    expect(read(link(short)).simplified).toBe(false)
    const long = [zigzags(210)]
    expect(made(long)).toMatchObject({ simplified: true })
    expect(read(link(long)).simplified).toBe(true)
    // Shared again by who received it, with nothing more left out.
    expect(read(link(short, undefined, { simplified: true })).simplified).toBe(true)
  })

  it('makes no link for a line longer than the limit, and says so', () => {
    expect(made([[at(0, 0), at(0, LINK_MAX_METRES - 1000)]]).url).not.toBeNull()
    expect(made([[at(0, 0), at(0, LINK_MAX_METRES + 1000)]])).toEqual({ url: null, tooLong: true })
  })

  it('does not slow down on a long stop in one place', () => {
    const stop = Array<TrackPosition>(100_000).fill(at(50, 50))
    const start = performance.now()
    expect(link([[at(0, 0), ...stop, at(100, 100)]])).not.toBeNull()
    // Quadratic, this took minutes.
    expect(performance.now() - start).toBeLessThan(2000)
  })
})

/** The bytes as a link's payload, with the check the format ends with. */
function packed(bytes: number[]): string {
  let hash = 0x811c9dc5
  for (const b of bytes) hash = Math.imul(hash ^ b, 0x01000193) >>> 0
  return Buffer.from([...bytes, (hash >>> 8) & 255, hash & 255]).toString('base64url')
}
const varint = (n: number) => {
  const out: number[] = []
  let rest = n
  while (rest >= 128) {
    out.push((rest % 128) + 128)
    rest = Math.floor(rest / 128)
  }
  return [...out, rest]
}
const signed = (n: number) => varint(n >= 0 ? n * 2 : -n * 2 - 1)
/** Version 1, no flags, no name, one part with these points. */
const bytesOf = (points: [lat: number, lng: number][], version = 1) => {
  let [lat, lng] = [0, 0]
  const out = [version, 0, 0, 1, 0, ...varint(points.length)]
  for (const [a, b] of points) {
    out.push(...signed(a - lat), ...signed(b - lng))
    ;[lat, lng] = [a, b]
  }
  return out
}
const GOOD: [number, number][] = [
  [4263000, 65000],
  [4263100, 65100],
]

describe('reading a link that cannot be trusted', () => {
  it('reads what is well made', () => {
    expect(readLink(packed(bytesOf(GOOD)))?.lines).toEqual([
      [
        [0.65, 42.63],
        [0.651, 42.631],
      ],
    ])
  })

  it.each([
    ['nothing', ''],
    ['not base64url', 'abc$%&'],
    ['padding and punctuation', `${packed(bytesOf(GOOD))}).`],
    ['too long', 'A'.repeat(LINK_MAX_LENGTH + 1)],
    ['an unknown version', packed(bytesOf(GOOD, 2))],
    ['bytes left over', packed([...bytesOf(GOOD), 0])],
    ['one point', packed(bytesOf([GOOD[0] as [number, number]]))],
    ['latitude out of range', packed(bytesOf([GOOD[0] as [number, number], [8_600_000, 0]]))],
    ['longitude out of range', packed(bytesOf([GOOD[0] as [number, number], [0, 18_000_001]]))],
    ['a number with no end', packed([1, 0, 0, 1, 0, 2, ...Array<number>(12).fill(255)])],
    ['more points than are there', packed([1, 0, 0, 1, 0, ...varint(1e9), 0, 0])],
    ['more points than are taken', packed(bytesOf(Array(LINK_MAX_POINTS + 1).fill(GOOD[0])))],
    ['no parts', packed([1, 0, 0, 0])],
    ['more parts than are taken', packed([1, 0, 0, ...varint(LINK_MAX_PARTS + 1)])],
    ['a first part that continues', packed([1, 0, 0, 1, 2, 2, 0, 0, 2, 2])],
    ['a name that is not text', packed([1, 0, 2, 0xc3, 0x28, ...bytesOf(GOOD).slice(3)])],
    ['a name longer than the text', packed([1, 0, ...varint(1e6)])],
  ])('refuses %s', (_, text) => {
    expect(readLink(text)).toBeNull()
  })

  it('refuses every text cut short, and every text with one letter changed', () => {
    const text = payload(link([zigzags(6)], 'Tuca') as string)
    for (let n = 0; n < text.length; n++) expect(readLink(text.slice(0, n))).toBeNull()
    for (let i = 0; i < text.length - 1; i++) {
      const other = text[i] === 'A' ? 'B' : 'A'
      expect(readLink(text.slice(0, i) + other + text.slice(i + 1))).toBeNull()
    }
  })

  it('refuses a line that would ask for the terrain of half a continent', () => {
    // Back and forth over 20 degrees, well within the limits of points and length of the text.
    const jumps = Array.from({ length: 130 }, (_, i): [number, number] => [
      4_263_000,
      i % 2 ? 2_000_000 : 0,
    ])
    expect(readLink(packed(bytesOf(jumps)))).toBeNull()
    const across = bytesOf([
      [1_000_000, 17_999_900],
      [1_000_000, -17_999_900],
    ])
    expect(readLink(packed(across))).toBeNull()
  })

  it('cleans the name of a link it did not make', () => {
    const name = [...new TextEncoder().encode('a\u202eb')]
    const got = readLink(packed([1, 0, name.length, ...name, ...bytesOf(GOOD).slice(3)]))
    expect(got?.name).toBe('ab')
  })
})
