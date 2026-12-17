import { decodeTerrarium } from './terrarium'

/** Tile offsets (dx, dy) of the 8 neighbours, in the order `padElevation` expects them. */
export const NEIGHBOUR_OFFSETS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const

/**
 * A square tile's elevation with one extra ring around it, `(size + 2)^2` values, so the Horn
 * kernel sees the real ground across tile borders. The ring comes from the RGBA pixels of the
 * 8 neighbouring tiles (order of `NEIGHBOUR_OFFSETS`); only their edge pixels are decoded.
 * Where a neighbour is missing the ring repeats the nearest pixel of the centre tile.
 */
export function padElevation(
  centre: Float32Array,
  size: number,
  neighbours: readonly (Uint8ClampedArray | undefined)[],
): Float32Array {
  if (centre.length !== size * size) {
    throw new Error(`Elevation has ${centre.length} values, expected ${size * size}`)
  }
  const stride = size + 2
  const out = new Float32Array(stride * stride)
  for (let y = 0; y < size; y++) {
    out.set(centre.subarray(y * size, (y + 1) * size), (y + 1) * stride + 1)
  }
  const clamp = (v: number) => Math.min(size - 1, Math.max(0, v))
  const neighbour = (dx: number, dy: number) =>
    neighbours[NEIGHBOUR_OFFSETS.findIndex(([ox, oy]) => ox === dx && oy === dy)]
  const wrap = (v: number) => ((v % size) + size) % size
  const sample = (rgba: Uint8ClampedArray, px: number, py: number) => {
    const at = (wrap(py) * size + wrap(px)) * 4
    return decodeTerrarium(rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0)
  }
  const ring = (px: number, py: number) => {
    const dx = px < 0 ? -1 : px >= size ? 1 : 0
    const dy = py < 0 ? -1 : py >= size ? 1 : 0
    const rgba = neighbour(dx, dy)
    const diagonal = dx !== 0 && dy !== 0
    // A missing diagonal neighbour borrows the edge pixel of a side neighbour next to it.
    const beside = diagonal ? neighbour(dx, 0) : undefined
    const above = diagonal ? neighbour(0, dy) : undefined
    let value: number
    if (rgba) value = sample(rgba, px, py)
    else if (beside) value = sample(beside, px, clamp(py))
    else if (above) value = sample(above, clamp(px), py)
    else value = centre[clamp(py) * size + clamp(px)] ?? 0
    out[(py + 1) * stride + px + 1] = value
  }
  for (let i = 0; i < size; i++) {
    ring(i, -1)
    ring(i, size)
    ring(-1, i)
    ring(size, i)
  }
  for (const py of [-1, size]) for (const px of [-1, size]) ring(px, py)
  return out
}
