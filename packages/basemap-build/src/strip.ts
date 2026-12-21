/**
 * The layers of the Protomaps basemap that the Ubac style draws (`packages/map-engine/src/labels`).
 * The others (`landuse`, `boundaries`, `pois`, `buildings`, `earth`, `landcover`) are about 90 % of
 * the tile bytes and are dropped from the archive (T012, decided by Alex on #90 and #91).
 */
export const BASEMAP_LAYERS = ['places', 'roads', 'water'] as const

const WIRE_VARINT = 0
const WIRE_64 = 1
const WIRE_LEN = 2
const WIRE_32 = 5
/** `Tile.layers` and `Layer.name` in the vector tile protobuf. */
const TILE_LAYERS = 3
const LAYER_NAME = 1

function readVarint(bytes: Uint8Array, at: number): [value: number, next: number] {
  let value = 0
  let scale = 1
  let i = at
  for (;;) {
    if (i >= bytes.length) throw new Error('Vector tile ends inside a varint')
    const byte = bytes[i++] as number
    value += (byte & 0x7f) * scale
    if (byte < 0x80) return [value, i]
    scale *= 128
  }
}

/** The end of the field value that starts at `at`, for a field of wire type `wire`. */
function skip(bytes: Uint8Array, at: number, wire: number): number {
  if (wire === WIRE_VARINT) return readVarint(bytes, at)[1]
  if (wire === WIRE_64) return at + 8
  if (wire === WIRE_32) return at + 4
  if (wire === WIRE_LEN) {
    const [length, start] = readVarint(bytes, at)
    return start + length
  }
  throw new Error(`Vector tile has a field of unknown wire type ${wire}`)
}

/** The `name` of one encoded `Layer` message, or undefined when it has none. */
function layerName(layer: Uint8Array): string | undefined {
  let at = 0
  while (at < layer.length) {
    const [key, next] = readVarint(layer, at)
    const wire = key & 7
    if (key >>> 3 === LAYER_NAME && wire === WIRE_LEN) {
      const [length, start] = readVarint(layer, next)
      return new TextDecoder().decode(layer.subarray(start, start + length))
    }
    at = skip(layer, next, wire)
  }
  return undefined
}

/**
 * The vector tile with only the layers in `keep`. Each kept layer is copied byte for byte, so
 * nothing is decoded but the layer names. Fields of the tile that are not layers stay.
 */
export function keepLayers(tile: Uint8Array, keep: ReadonlySet<string>): Uint8Array {
  const parts: Uint8Array[] = []
  let at = 0
  while (at < tile.length) {
    const [key, next] = readVarint(tile, at)
    const wire = key & 7
    const end = skip(tile, next, wire)
    if (end > tile.length) throw new Error('Vector tile ends inside a field')
    if (key >>> 3 === TILE_LAYERS && wire === WIRE_LEN) {
      const start = readVarint(tile, next)[1]
      const name = layerName(tile.subarray(start, end))
      if (name !== undefined && keep.has(name)) parts.push(tile.subarray(at, end))
    } else {
      parts.push(tile.subarray(at, end))
    }
    at = end
  }
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
