/** The two answers of the sun worker as pictures. Pure, so that it is tested without a canvas. */
import { blau, grafit } from '@ubac/design-tokens'
import type { Block } from './ground'
import { SHADE, UNKNOWN } from './shade'

/** Blue for the shade: warm colours are for slope and avalanches (constitution II). */
export const SHADE_COLOUR = blau[900]
export const SHADE_OPACITY = 0.72
/** Lighter than any shade, so that ground not known is not taken for ground in the sun. */
export const UNKNOWN_COLOUR = grafit[400]
export const UNKNOWN_OPACITY = 0.6

const rgba = (hex: string, opacity: number): [number, number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
  Math.round(opacity * 255),
]

/** A pixel of `ImageData`, whose bytes are read in order, as one number. */
const pixel = (hex: string, opacity: number) =>
  new Uint32Array(new Uint8ClampedArray(rgba(hex, opacity)).buffer)[0] as number

const shadePixel = pixel(SHADE_COLOUR, SHADE_OPACITY)
const unknownPixel = pixel(UNKNOWN_COLOUR, UNKNOWN_OPACITY)

/** The part of a picture, in its pixels, that another one covers. */
export interface Hole {
  x: number
  y: number
  width: number
  height: number
}

/** The hole that a finer block leaves in a coarser one with tiles of `size` cells. */
export function holeOf(near: Block, far: Block, size: number): Hole {
  const scale = size / 2 ** (near.z - far.z)
  return {
    x: near.x * scale - far.x * size,
    y: near.y * scale - far.y * size,
    width: near.cols * scale,
    height: near.rows * scale,
  }
}

/** Sun is left clear: the terrain shows as it is. */
export function paintShade(shade: Uint8Array, width: number, hole?: Hole): Uint8ClampedArray {
  const pixels = new Uint32Array(shade.length)
  for (let i = 0; i < shade.length; i++) {
    const at = shade[i]
    pixels[i] = at === SHADE ? shadePixel : at === UNKNOWN ? unknownPixel : 0
  }
  if (hole) {
    for (let y = hole.y; y < hole.y + hole.height; y++) {
      const start = y * width + hole.x
      pixels.fill(0, start, start + hole.width)
    }
  }
  return new Uint8ClampedArray(pixels.buffer)
}
