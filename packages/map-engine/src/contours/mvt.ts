/**
 * A vector tile with one layer of lines: the little of the format that the contours need.
 * https://github.com/mapbox/vector-tile-spec/tree/master/2.1
 */
export const CONTOUR_SOURCE_LAYER = 'contour'
export const EXTENT = 4096

export interface Line {
  ele: number
  index: boolean
  /** Whole tile units; no point repeated. */
  points: [number, number][]
}

function varint(out: number[], value: number): void {
  let rest = value
  while (rest > 127) {
    out.push((rest % 128) | 128)
    rest = Math.floor(rest / 128)
  }
  out.push(rest)
}

/** A length-delimited field. */
function field(out: number[], number: number, bytes: ArrayLike<number>): void {
  varint(out, (number << 3) | 2)
  varint(out, bytes.length)
  for (let i = 0; i < bytes.length; i++) out.push(bytes[i] as number)
}

/** A number field. */
function uint(out: number[], number: number, value: number): void {
  varint(out, number << 3)
  varint(out, value)
}

const zigzag = (value: number) => (value << 1) ^ (value >> 31)
const text = (value: string) => new TextEncoder().encode(value)

export function encodeContours(lines: readonly Line[]): Uint8Array {
  if (lines.length === 0) return new Uint8Array(0)
  const values: number[] = []
  const tagValue = (value: number) => {
    const at = values.indexOf(value)
    return at < 0 ? values.push(value) - 1 : at
  }
  const layer: number[] = []
  field(layer, 1, text(CONTOUR_SOURCE_LAYER))
  for (const { ele, index, points } of lines) {
    const tags: number[] = []
    for (const tag of [0, tagValue(ele), 1, tagValue(index ? 1 : 0)]) varint(tags, tag)
    const geometry: number[] = []
    let [x, y] = [0, 0]
    points.forEach(([px, py], i) => {
      // MoveTo the first point, then one LineTo for all the others.
      if (i === 0) varint(geometry, (1 << 3) | 1)
      if (i === 1) varint(geometry, ((points.length - 1) << 3) | 2)
      varint(geometry, zigzag(px - x))
      varint(geometry, zigzag(py - y))
      ;[x, y] = [px, py]
    })
    const feature: number[] = []
    field(feature, 2, tags)
    uint(feature, 3, 2)
    field(feature, 4, geometry)
    field(layer, 2, feature)
  }
  field(layer, 3, text('ele'))
  field(layer, 3, text('index'))
  for (const value of values) {
    const out: number[] = []
    uint(out, 5, value)
    field(layer, 4, out)
  }
  uint(layer, 5, EXTENT)
  uint(layer, 15, 2)
  const tile: number[] = []
  field(tile, 3, layer)
  return new Uint8Array(tile)
}
