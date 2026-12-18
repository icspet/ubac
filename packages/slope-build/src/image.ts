import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import decode, { init } from '@jsquash/webp/decode.js'
import type { DecodedImage } from '@ubac/map-engine/slope'

let ready: Promise<void> | undefined

/** The wasm decoder does not find its binary in node, so it is compiled from disk once. */
function load(): Promise<void> {
  ready ??= (async () => {
    const wasm = createRequire(import.meta.url).resolve('@jsquash/webp/codec/dec/webp_dec.wasm')
    const bytes = readFileSync(wasm)
    await init({
      wasmBinary: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    })
  })().catch((error) => {
    // A failed load must not be cached: the next call tries again.
    ready = undefined
    throw error
  })
  return ready
}

/**
 * Decodes a Mapterhorn tile (WebP) to RGBA, as `SlopeTileDeps['decodeImage']` asks for. The RGB
 * channels hold the Terrarium elevation, so they must come back untouched: lossless WebP does.
 */
export async function decodeImage(bytes: ArrayBuffer): Promise<DecodedImage> {
  await load()
  const { data, width, height } = await decode(bytes)
  return { data, width, height }
}
