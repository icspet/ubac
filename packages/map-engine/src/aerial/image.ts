/** What the page and the photo worker share: kept apart so that the worker carries no borders. */

/** The pixels on a side of the image the services give. */
export const AERIAL_IMAGE_SIZE = 256

/** An image and the square of the tile it fills, in the tile's pixels. */
export interface PlacedImage {
  image: ArrayBuffer
  x: number
  y: number
  size: number
}
