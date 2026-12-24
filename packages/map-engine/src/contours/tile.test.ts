import { describe, expect, it } from 'vitest'
import { contourTile, demTilesFor } from './tile'

/** The smallest reader of a vector tile: the lines of one layer, with their two properties. */
function read(bytes: Uint8Array) {
  let at = 0
  const varint = (buffer: Uint8Array) => {
    let value = 0
    let scale = 1
    let byte: number
    do {
      byte = buffer[at++] ?? 0
      value += (byte & 127) * scale
      scale *= 128
    } while (byte > 127)
    return value
  }
  const fields = (buffer: Uint8Array) => {
    const out: [number, number | Uint8Array][] = []
    at = 0
    while (at < buffer.length) {
      const tag = varint(buffer)
      if ((tag & 7) === 0) out.push([tag >> 3, varint(buffer)])
      else {
        const length = varint(buffer)
        out.push([tag >> 3, buffer.subarray(at, at + length)])
        at += length
      }
    }
    return out
  }
  const packed = (buffer: Uint8Array) => {
    const out: number[] = []
    at = 0
    while (at < buffer.length) out.push(varint(buffer))
    return out
  }
  const layer = fields(bytes)[0]?.[1] as Uint8Array
  const parts = fields(layer)
  const values = parts
    .filter(([n]) => n === 4)
    .map(([, v]) => fields(v as Uint8Array)[0]?.[1] as number)
  return parts
    .filter(([n]) => n === 2)
    .map(([, feature]) => {
      const inside = new Map(fields(feature as Uint8Array))
      const tags = packed(inside.get(2) as Uint8Array)
      const commands = packed(inside.get(4) as Uint8Array)
      const points: [number, number][] = []
      let x = 0
      let y = 0
      for (let i = 0; i < commands.length; ) {
        const command = commands[i++] ?? 0
        for (let n = command >> 3; n > 0; n--) {
          const [dx = 0, dy = 0] = [commands[i++], commands[i++]].map((v = 0) =>
            v % 2 ? -(v + 1) / 2 : v / 2,
          )
          x += dx
          y += dy
          points.push([x, y])
        }
      }
      return { ele: values[tags[1] ?? 0], index: values[tags[3] ?? 0], points }
    })
}

/** A tilted plane in the pixels of the whole world at the DEM zoom of the tile. */
const plane =
  (perPixelX: number, perPixelY: number, x0: number, y0: number) => (px: number, py: number) =>
    2000 + perPixelX * (px - x0) + perPixelY * (py - y0)

describe('demTilesFor', () => {
  it('reads the quarter of a tile a zoom lower, and the sides it touches', () => {
    expect(demTilesFor({ z: 14, x: 8220, y: 6042 })).toEqual([
      { z: 13, x: 4109, y: 3020 },
      { z: 13, x: 4110, y: 3020 },
      { z: 13, x: 4109, y: 3021 },
      { z: 13, x: 4110, y: 3021 },
    ])
    expect(demTilesFor({ z: 12, x: 2055, y: 1511 })).toEqual([
      { z: 11, x: 1027, y: 755 },
      { z: 11, x: 1028, y: 755 },
      { z: 11, x: 1027, y: 756 },
      { z: 11, x: 1028, y: 756 },
    ])
  })
})

describe('contourTile', () => {
  it('meets its neighbour at the border, line by line', () => {
    // Rough ground: each side would drop different points of a winding line.
    const grounds = [
      plane(0.7, 1.9, 0, 0),
      (px: number, py: number) =>
        2000 +
        0.3 * (px % 4096) +
        1.5 * (py % 4096) +
        Math.sin((px + py * 0.6) * 0.5) * 9 +
        Math.sin(px * 1.9) * 3,
    ]
    for (const [z, at] of [13, 14].flatMap((z) => grounds.map((at) => [z, at] as const))) {
      const [x, y] = [8221, 6043]
      const left = read(contourTile({ z, x, y }, at))
      const right = read(contourTile({ z, x: x + 1, y }, at))
      /** Where each line crosses a vertical border of its tile. */
      const crossing = (lines: ReturnType<typeof read>, edge: number) =>
        lines
          .flatMap(({ ele, points }) =>
            points.slice(1).flatMap(([bx, by], i) => {
              const [ax, ay] = points[i] as [number, number]
              if ((ax - edge) * (bx - edge) > 0 || ax === bx) return []
              const at = ay + ((by - ay) * (edge - ax)) / (bx - ax)
              return at > 0 && at < 4096 ? [[ele as number, at] as const] : []
            }),
          )
          .sort(([a, p], [b, q]) => a - b || p - q)
      const [here, there] = [crossing(left, 4096), crossing(right, 0)]
      expect(here.length).toBeGreaterThan(0)
      expect(here.map(([ele]) => ele)).toEqual(there.map(([ele]) => ele))
      // The same place but for the rounding to whole tile units.
      for (const [i, [, at]] of here.entries()) {
        expect(Math.abs(at - (there[i]?.[1] ?? 0))).toBeLessThan(1)
      }
    }
  })

  it('marks every fifth line', () => {
    const at = plane(4, 0, 4110 * 256, 3021 * 256)
    const lines = read(contourTile({ z: 13, x: 4110, y: 3021 }, at))
    expect(lines.length).toBeGreaterThan(1)
    for (const { ele, index } of lines) {
      expect((ele as number) % 100).toBe(0)
      expect(index).toBe((ele as number) % 500 === 0 ? 1 : 0)
    }
  })

  it('draws only the 100 m lines where the elevation is coarse', () => {
    const at = plane(0.5, 0, 8220 * 256, 6042 * 256)
    const tile = { z: 14, x: 8220, y: 6042 }
    const heights = (coarse: boolean) => read(contourTile(tile, at, coarse)).map((l) => l.ele)
    expect(heights(false)).toContain(2020)
    expect(heights(true).length).toBeGreaterThan(0)
    for (const ele of heights(true)) expect((ele as number) % 100).toBe(0)
  })

  it('draws no wall where the ground meets a fill of 0 m', () => {
    const filled = plane(1, 0, 4110 * 256 - 50, 0)
    const lines = read(
      contourTile({ z: 13, x: 4110, y: 3021 }, (px, py) =>
        px - 4110 * 256 < 128 ? filled(px, py) : 0,
      ),
    )
    // The ground goes from 2049 m to 2177 m: one line, and none of those down to 0 m.
    expect(lines.map((l) => l.ele)).toEqual([2100])
  })

  it('is empty below the first zoom and where there is no data', () => {
    expect(contourTile({ z: 11, x: 1027, y: 755 }, plane(1, 1, 0, 0))).toHaveLength(0)
    expect(contourTile({ z: 13, x: 4110, y: 3021 }, () => Number.NaN)).toHaveLength(0)
  })
})
