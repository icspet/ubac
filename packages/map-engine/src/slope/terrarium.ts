/** Terrarium encoding: elevation in metres = R * 256 + G + B / 256 - 32768. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768
}

/** Decodes RGBA pixel data (alpha ignored) into one elevation in metres per pixel. */
export function decodeTerrariumTile(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(rgba.length / 4)
  for (let i = 0; i < out.length; i++) {
    out[i] = decodeTerrarium(rgba[i * 4] ?? 0, rgba[i * 4 + 1] ?? 0, rgba[i * 4 + 2] ?? 0)
  }
  return out
}
