import { risc } from '@ubac/design-tokens'

export type Risc = Readonly<Record<30 | 35 | 40 | 45, string>>

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

/** CRC32 (the PNG one, polynomial 0xEDB88320) of `bytes`. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = (TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** The token colours as the RGB bytes of palette entries 1 to 4 (classes 30, 35, 40, 45). */
function classRgb(colours: Risc): number[] {
  return ([30, 35, 40, 45] as const).flatMap((k) => {
    const hex = colours[k]
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Slope colour ${k} is not #RRGGBB: ${hex}`)
    return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
  })
}

/**
 * Gives a class tile the `risc` token colours by rewriting its `PLTE` (entries 1 to 4) and
 * `tRNS` (index 0 transparent) chunks, with their CRC, and copying every other byte. No pixel
 * is decoded: the archives hold only class indices, so the tokens are the one source of the
 * colours and a token change needs no rebuild. An empty buffer (a tile with no data) comes
 * back as is. Anything else that is not a PNG with a palette throws.
 */
export function recolourClassTile(data: ArrayBuffer, colours: Risc = risc): ArrayBuffer {
  if (data.byteLength === 0) return data
  const out = new Uint8Array(data.slice(0))
  const view = new DataView(out.buffer)
  if (out.length < 8 || SIGNATURE.some((b, i) => out[i] !== b))
    throw new Error('Class tile is not a PNG')
  const rgb = classRgb(colours)
  let found = false
  for (let o = 8; o + 12 <= out.length; ) {
    const length = view.getUint32(o)
    const type = String.fromCharCode(...out.subarray(o + 4, o + 8))
    const end = o + 8 + length
    if (end + 4 > out.length) throw new Error('Class tile PNG is truncated')
    if (type === 'PLTE') {
      if (length < 15) throw new Error('Class tile PLTE has fewer than 5 entries')
      out.set([0, 0, 0, ...rgb], o + 8)
      found = true
    } else if (type === 'tRNS') {
      // Index 0 is "under 30 degrees": transparent. Entries beyond it stay opaque.
      out.fill(255, o + 8, end)
      if (length > 0) out[o + 8] = 0
    }
    if (type === 'PLTE' || type === 'tRNS') view.setUint32(end, crc32(out.subarray(o + 4, end)))
    o = end + 4
  }
  if (!found) throw new Error('Class tile has no PLTE chunk')
  return out.buffer
}
