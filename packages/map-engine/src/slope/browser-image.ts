import type { DecodedImage } from './core'
import { encodePng } from './png'

export { encodePng }

// Elevation lives in the RGB values, where one more in the red is 256 m: the browser must not
// colour-manage or premultiply them, and must give back what the picture has. Browsers that guard
// against fingerprinting (Safari 26, Brave, Firefox when asked to) add noise to what is read from a
// canvas. A `VideoFrame` has none: MapLibre reads its elevation that way in them too.

const AS_IT_IS = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as const

type Reader = (bitmap: ImageBitmap) => Promise<Uint8ClampedArray>

const readCanvas: Reader = async (bitmap) => {
  const { width, height } = bitmap
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas is not available')
  ctx.drawImage(bitmap, 0, 0)
  return ctx.getImageData(0, 0, width, height).data
}

const readVideoFrame: Reader = async (bitmap) => {
  const { width, height } = bitmap
  const frame = new VideoFrame(bitmap, { timestamp: 0 })
  try {
    const { format } = frame
    if (!format || !/^(RGB|BGR)[AX]$/.test(format)) throw new Error(`Cannot read ${format} pixels`)
    const bytes = new Uint8Array(frame.allocationSize())
    const [plane] = await frame.copyTo(bytes)
    if (!plane) throw new Error('The picture has no pixels')
    const red = format.startsWith('BGR') ? 2 : 0
    const opaque = format.endsWith('X')
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) {
      let from = plane.offset + y * plane.stride
      let to = y * width * 4
      for (let x = 0; x < width; x++, from += 4, to += 4) {
        data[to] = bytes[from + red] as number
        data[to + 1] = bytes[from + 1] as number
        data[to + 2] = bytes[from + 2 - red] as number
        data[to + 3] = opaque ? 255 : (bytes[from + 3] as number)
      }
    }
    return data
  } finally {
    frame.close()
  }
}

/** The side of the picture that a reader is tried on. */
const SAMPLE = 16

/** Whether a reader gives back every value of a picture that is known. */
async function isExact(read: Reader): Promise<boolean> {
  const known = Uint8ClampedArray.from({ length: SAMPLE * SAMPLE * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * 37) & 255,
  )
  // From a file, as the tiles are, so that the browser's own decoding is tried too.
  const file = new Blob([await encodePng(known, SAMPLE, SAMPLE)])
  const bitmap = await createImageBitmap(file, AS_IT_IS)
  try {
    const got = await read(bitmap)
    return known.every((value, i) => value === got[i])
  } finally {
    bitmap.close()
  }
}

let reader: Promise<Reader> | undefined

async function findReader(): Promise<Reader> {
  if (await isExact(readCanvas)) return readCanvas
  if (typeof VideoFrame !== 'undefined' && (await isExact(readVideoFrame))) return readVideoFrame
  // Better no figure than a wrong one.
  throw new Error('This browser changes the pixels it reads: elevation cannot be read')
}

/** The first way of reading that is exact in this browser. Asked once, and again if it failed. */
function exactReader(): Promise<Reader> {
  reader ??= findReader().catch((error) => {
    reader = undefined
    throw error
  })
  return reader
}

/** The square of a tile that a finer one covers, enlarged with its pixels as they are. */
export async function enlarge(
  bytes: ArrayBuffer,
  { x0, y0, size }: { x0: number; y0: number; size: number },
  to: number,
): Promise<ImageBitmap> {
  const whole = await createImageBitmap(new Blob([bytes]))
  try {
    // Not with the `resizeQuality` of the bitmap: a browser that ignores it would mix the classes.
    const canvas = new OffscreenCanvas(to, to)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas is not available')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(whole, x0, y0, size, size, 0, 0, to, to)
    return canvas.transferToImageBitmap()
  } finally {
    whole.close()
  }
}

export async function decodeImage(bytes: ArrayBuffer): Promise<DecodedImage> {
  const read = await exactReader()
  const bitmap = await createImageBitmap(new Blob([bytes]), AS_IT_IS)
  try {
    const { width, height } = bitmap
    return { data: await read(bitmap), width, height }
  } finally {
    bitmap.close()
  }
}
