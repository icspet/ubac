/**
 * Reading a vector tile: the little of the format that Ubac needs, so that no decoder is added.
 * https://github.com/mapbox/vector-tile-spec/tree/master/2.1
 */

/** Protobuf reader. */
class Reader {
  readonly buf: Uint8Array
  readonly end: number
  pos: number
  constructor(buf: Uint8Array, start: number, end: number) {
    this.buf = buf
    this.pos = start
    this.end = end
  }
  varint(): number {
    let result = 0
    let scale = 1
    for (;;) {
      if (this.pos >= this.end) throw new Error('truncated varint')
      const b = this.buf[this.pos++] as number
      result += (b & 127) * scale
      if (b < 128) return result
      scale *= 128
    }
  }
  /** Start and end of a length-delimited field's body, moving past it. */
  bytes(): [number, number] {
    const len = this.varint()
    const start = this.pos
    this.pos += len
    if (this.pos > this.end) throw new Error('truncated field')
    return [start, start + len]
  }
  string(): string {
    return new TextDecoder().decode(this.buf.subarray(...this.bytes()))
  }
  /** Calls `fn(fieldNumber, wireType)` for each field; `fn` must read the value. */
  each(fn: (field: number, wire: number) => void) {
    while (this.pos < this.end) {
      const key = this.varint()
      fn(Math.floor(key / 8), key & 7)
    }
  }
  /** A reader of the length-delimited field here. */
  message(): Reader {
    return new Reader(this.buf, ...this.bytes())
  }
  skip(wire: number) {
    if (wire === 0) this.varint()
    else if (wire === 2) this.bytes()
    else if (wire === 1) this.pos += 8
    else if (wire === 5) this.pos += 4
    else throw new Error(`unsupported wire type ${wire}`)
  }
}

export interface Feature {
  /** The tags with a text value. Numbers and booleans read as ''. */
  tags: Record<string, string>
  /** The rings of a polygon, without their closing point, or the parts of a line, in tile units. */
  geometry: () => [number, number][][]
}

export interface Layer {
  name: string
  extent: number
  features: Feature[]
}

const unzig = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2)

function readParts(r: Reader): [number, number][][] {
  const parts: [number, number][][] = []
  let part: [number, number][] = []
  let x = 0
  let y = 0
  while (r.pos < r.end) {
    const command = r.varint()
    const id = command % 8
    const count = Math.floor(command / 8)
    if (id === 7) {
      if (part.length) parts.push(part)
      part = []
      continue
    }
    if (id !== 1 && id !== 2) throw new Error(`unknown geometry command ${id}`)
    for (let i = 0; i < count; i++) {
      x += unzig(r.varint())
      y += unzig(r.varint())
      if (id === 1 && part.length) {
        parts.push(part)
        part = []
      }
      part.push([x, y])
    }
  }
  if (part.length) parts.push(part)
  return parts
}

function readFeature(r: Reader, keys: string[], values: string[]): Feature {
  const tags: Record<string, string> = {}
  const ids: number[] = []
  let geometry: [number, number] = [0, 0]
  r.each((field, wire) => {
    if (field === 2 && wire === 2) {
      const packed = r.message()
      while (packed.pos < packed.end) ids.push(packed.varint())
    } else if (field === 4 && wire === 2) geometry = r.bytes()
    else r.skip(wire)
  })
  for (let i = 0; i + 1 < ids.length; i += 2) {
    const key = keys[ids[i] as number]
    const value = values[ids[i + 1] as number]
    if (key === undefined || value === undefined) throw new Error('feature points at a missing tag')
    tags[key] = value
  }
  return { tags, geometry: () => readParts(new Reader(r.buf, ...geometry)) }
}

function readLayer(r: Reader): Layer {
  const layer: Layer = { name: '', extent: 4096, features: [] }
  const keys: string[] = []
  const values: string[] = []
  const features: Reader[] = []
  r.each((field, wire) => {
    if (field === 1 && wire === 2) layer.name = r.string()
    else if (field === 2 && wire === 2) features.push(r.message())
    else if (field === 3 && wire === 2) keys.push(r.string())
    else if (field === 4 && wire === 2) {
      const value = r.message()
      let text = ''
      value.each((vf, vw) => {
        if (vf === 1 && vw === 2) text = value.string()
        else value.skip(vw)
      })
      values.push(text)
    } else if (field === 5 && wire === 0) layer.extent = r.varint()
    else r.skip(wire)
  })
  // Read last: the keys and values they point at may come after them.
  layer.features = features.map((feature) => readFeature(feature, keys, values))
  return layer
}

/** The layers of a tile that is not gzipped. Throws if the bytes are not a vector tile. */
export function readLayers(tile: Uint8Array): Layer[] {
  const layers: Layer[] = []
  const top = new Reader(tile, 0, tile.length)
  top.each((field, wire) => {
    if (field === 3 && wire === 2) layers.push(readLayer(top.message()))
    else top.skip(wire)
  })
  return layers
}
