/** Children of a parent tile in reading order: north-west, north-east, south-west, south-east. */
export type Children = readonly [
  Uint8Array | undefined,
  Uint8Array | undefined,
  Uint8Array | undefined,
  Uint8Array | undefined,
]

/** A class tile of the pyramid: z/x/y plus one class index (0 to 4) per pixel, row-major. */
export interface PyramidTile {
  z: number
  x: number
  y: number
  indices: Uint8Array
}

export const tileKey = (z: number, x: number, y: number) => `${z}/${x}/${y}`

/**
 * The parent of four child class tiles of `size * size` pixels: each parent pixel is the highest
 * class of the 2x2 child pixels it covers, so one steep pixel survives every level. The DEM is
 * never reduced. A parent is absent (`undefined`) only when all four children are; otherwise an
 * absent child counts as class 0 everywhere. `size` must be even, as 512 is.
 *
 * Boxes are snapped to the z8 grid (`snapToZp`), so a z8 tile is built whole and a parent never has
 * a child outside the built area. Inside a built z8 tile an absent child therefore means only
 * that the DEM has no source tile there (sea or void), and class 0 is the right fill.
 */
export function reduceTile(children: Children, size: number): Uint8Array | undefined {
  if (!Number.isInteger(size) || size < 2 || size % 2 !== 0) {
    throw new Error(`Tile size ${size} is not an even integer`)
  }
  for (const child of children) {
    if (child !== undefined && child.length !== size * size) {
      throw new Error(`Got ${child.length} class indices, expected ${size * size}`)
    }
  }
  if (children.every((child) => child === undefined)) return undefined
  const half = size / 2
  const out = new Uint8Array(size * size)
  for (const [quadrant, child] of children.entries()) {
    if (child === undefined) continue
    const x0 = (quadrant % 2) * half
    const y0 = Math.floor(quadrant / 2) * half
    for (let y = 0; y < half; y++) {
      const top = 2 * y * size
      const bottom = top + size
      for (let x = 0; x < half; x++) {
        const at = 2 * x
        out[(y0 + y) * size + x0 + x] = Math.max(
          child[top + at] as number,
          child[top + at + 1] as number,
          child[bottom + at] as number,
          child[bottom + at + 1] as number,
        )
      }
    }
  }
  return out
}

/**
 * Builds the levels `baseZoom - 1` down to `minZoom` from the tiles of `baseZoom`. Returns only
 * the parent levels. Meant for tests and small blocks; a region build calls `reduceTile` per
 * parent to keep memory low.
 */
export function reducePyramid(
  base: readonly PyramidTile[],
  minZoom: number,
  size: number,
): PyramidTile[] {
  const first = base[0]
  if (first === undefined) return []
  const baseZoom = first.z
  if (base.some((t) => t.z !== baseZoom)) throw new Error('Base tiles are not all on one zoom')
  if (minZoom > baseZoom) throw new Error(`Zp ${minZoom} is above the base zoom ${baseZoom}`)
  const out: PyramidTile[] = []
  let level = new Map(
    base.map((t) => [tileKey(t.z, t.x, t.y), { x: t.x, y: t.y, indices: t.indices }]),
  )
  for (let z = baseZoom - 1; z >= minZoom; z--) {
    const parents = new Map<string, { x: number; y: number }>()
    for (const { x, y } of level.values()) {
      parents.set(tileKey(z, x >> 1, y >> 1), { x: x >> 1, y: y >> 1 })
    }
    const next = new Map<string, { x: number; y: number; indices: Uint8Array }>()
    for (const [key, { x, y }] of parents) {
      const at = (dx: number, dy: number) =>
        level.get(tileKey(z + 1, 2 * x + dx, 2 * y + dy))?.indices
      const indices = reduceTile([at(0, 0), at(1, 0), at(0, 1), at(1, 1)], size)
      if (indices === undefined) continue
      next.set(key, { x, y, indices })
      out.push({ z, x, y, indices })
    }
    level = next
  }
  return out
}
