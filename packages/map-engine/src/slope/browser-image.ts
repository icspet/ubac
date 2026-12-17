import type { DecodedImage } from './core'

// Elevation lives in the RGB values, so the browser must not colour-manage or premultiply them.
// Browsers that add fingerprinting noise to getImageData (Brave, Firefox with
// resistFingerprinting) will corrupt elevation here.
export async function decodeImage(bytes: ArrayBuffer): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(new Blob([bytes]), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas is not available')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { data, width, height }
}

export async function encodePng(rgba: Uint8ClampedArray, width: number, height: number) {
  const image = new ImageData(new Uint8ClampedArray(rgba), width, height)
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas is not available')
    ctx.putImageData(image, 0, 0)
    return (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas is not available')
  ctx.putImageData(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  return blob.arrayBuffer()
}
