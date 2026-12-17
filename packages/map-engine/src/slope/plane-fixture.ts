import type { SlopeTileDeps } from './core'

export const SIZE = 512

/** Terrarium bytes for an elevation in metres. */
export function terrarium(metres: number): [number, number, number] {
  const v = Math.round((metres + 32768) * 256)
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256]
}

/**
 * Test deps over one plane that continues across tiles: elevation rises `dx` metres per pixel
 * along x and `dy` along y, counted from the pixel (0, 0) of `origin`. Tiles for which `have`
 * is false are missing. `getCalls` lists the tiles asked for; `encoded` the RGBA of each PNG.
 */
export function planeDeps(
  origin: { x: number; y: number },
  dx: number,
  dy: number,
  have: (x: number, y: number) => boolean = () => true,
) {
  const images = new Map<ArrayBuffer, Uint8ClampedArray>()
  const encoded: Uint8ClampedArray[] = []
  const getCalls: { z: number; x: number; y: number }[] = []
  const deps: SlopeTileDeps = {
    getTile: async (t) => {
      getCalls.push(t)
      if (!have(t.x, t.y)) return undefined
      const bytes = new ArrayBuffer(8)
      const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
      for (let py = 0; py < SIZE; py++) {
        for (let px = 0; px < SIZE; px++) {
          const gx = px + (t.x - origin.x) * SIZE
          const gy = py + (t.y - origin.y) * SIZE
          rgba.set([...terrarium(3000 + gx * dx + gy * dy), 255], (py * SIZE + px) * 4)
        }
      }
      images.set(bytes, rgba)
      return bytes
    },
    decodeImage: async (bytes) => ({
      data: images.get(bytes) as Uint8ClampedArray,
      width: SIZE,
      height: SIZE,
    }),
    encodePng: async (rgba) => {
      encoded.push(rgba)
      return new ArrayBuffer(4)
    },
  }
  return { deps, encoded, getCalls }
}

/** RGBA of one pixel of an encoded slope tile. */
export function pixelAt(rgba: Uint8ClampedArray | undefined, px: number, py: number): number[] {
  const i = (py * SIZE + px) * 4
  return Array.from(rgba?.slice(i, i + 4) ?? [])
}
