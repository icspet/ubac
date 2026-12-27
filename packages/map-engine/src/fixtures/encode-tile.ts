/**
 * Minimal vector tile writer for tests: builds coverage tiles with holes and overlaps that the
 * real fixtures lack. Not shipped.
 */
const varint = (n: number): number[] => {
  const out: number[] = []
  let v = n
  while (v > 127) {
    out.push((v % 128) | 128)
    v = Math.floor(v / 128)
  }
  out.push(v)
  return out
}
const field = (num: number, wire: number, body: number[]) => [...varint(num * 8 + wire), ...body]
const bytesOf = (num: number, body: number[]) => field(num, 2, [...varint(body.length), ...body])
const zig = (n: number) => (n << 1) ^ (n >> 31)
const text = (s: string) => [...new TextEncoder().encode(s)]

/** One layer `coverage` with `source` polygons; each polygon is a list of rings of [x, y]. */
export function encodeTile(
  features: { source: string; rings: [number, number][][] }[],
  extent = 4096,
) {
  const layer: number[] = [...bytesOf(1, text('coverage'))]
  const values = [...new Set(features.map((f) => f.source))]
  for (const f of features) {
    const geometry: number[] = []
    // The cursor carries over from one ring to the next, as in the format.
    let cx = 0
    let cy = 0
    for (const ring of f.rings) {
      const [x0, y0] = ring[0] as [number, number]
      geometry.push(...varint((1 << 3) | 1), ...varint(zig(x0 - cx)), ...varint(zig(y0 - cy)))
      cx = x0
      cy = y0
      geometry.push(...varint(((ring.length - 1) << 3) | 2))
      for (const [x, y] of ring.slice(1)) {
        geometry.push(...varint(zig(x - cx)), ...varint(zig(y - cy)))
        cx = x
        cy = y
      }
      geometry.push(...varint((1 << 3) | 7))
    }
    const tags = [...varint(0), ...varint(values.indexOf(f.source))]
    layer.push(
      ...bytesOf(2, [...bytesOf(2, tags), ...field(3, 0, varint(3)), ...bytesOf(4, geometry)]),
    )
  }
  layer.push(...bytesOf(3, text('source')))
  for (const v of values) layer.push(...bytesOf(4, bytesOf(1, text(v))))
  layer.push(...field(5, 0, varint(extent)), ...field(15, 0, varint(2)))
  return new Uint8Array(bytesOf(3, layer))
}

export const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

/** One layer of lines, as the basemap's `roads`: each feature has its parts and its text tags. */
export function encodeLines(name: string, features: Shape[], extent = 4096) {
  return encodeLayer(name, features, 'line', extent)
}

/** One layer of polygons: each part of a feature is a ring, without its closing point. */
export function encodePolygons(name: string, features: Shape[], extent = 4096) {
  return encodeLayer(name, features, 'polygon', extent)
}

interface Shape {
  tags: Record<string, string>
  parts: [number, number][][]
}

function encodeLayer(name: string, features: Shape[], type: 'line' | 'polygon', extent: number) {
  const layer: number[] = [...bytesOf(1, text(name))]
  const keys = [...new Set(features.flatMap((f) => Object.keys(f.tags)))]
  const values = [...new Set(features.flatMap((f) => Object.values(f.tags)))]
  for (const f of features) {
    const geometry: number[] = []
    let cx = 0
    let cy = 0
    for (const part of f.parts) {
      part.forEach(([x, y], i) => {
        if (i === 0) geometry.push(...varint((1 << 3) | 1))
        if (i === 1) geometry.push(...varint(((part.length - 1) << 3) | 2))
        geometry.push(...varint(zig(x - cx)), ...varint(zig(y - cy)))
        cx = x
        cy = y
      })
      if (type === 'polygon') geometry.push(...varint((1 << 3) | 7))
    }
    const tags = Object.entries(f.tags).flatMap(([k, v]) => [
      ...varint(keys.indexOf(k)),
      ...varint(values.indexOf(v)),
    ])
    layer.push(
      ...bytesOf(2, [
        ...bytesOf(2, tags),
        ...field(3, 0, varint(type === 'line' ? 2 : 3)),
        ...bytesOf(4, geometry),
      ]),
    )
  }
  for (const k of keys) layer.push(...bytesOf(3, text(k)))
  for (const v of values) layer.push(...bytesOf(4, bytesOf(1, text(v))))
  layer.push(...field(5, 0, varint(extent)), ...field(15, 0, varint(2)))
  return new Uint8Array(bytesOf(3, layer))
}
