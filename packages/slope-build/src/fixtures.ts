import type { DecodedImage } from '@ubac/map-engine/slope'

/** Terrarium bytes for an elevation in metres. */
export function terrarium(metres: number): [number, number, number] {
  const v = Math.round((metres + 32768) * 256)
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256]
}

/** A square Terrarium tile whose elevation at pixel (x, y) is `elevation(x, y)`. */
export function demTile(size: number, elevation: (x: number, y: number) => number): DecodedImage {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++)
      data.set([...terrarium(elevation(x, y)), 255], (y * size + x) * 4)
  }
  return { data, width: size, height: size }
}
