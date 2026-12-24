/** The contour worker: elevation bytes in, a vector tile out. See `layers/contour-layer.ts`. */
import type { ContourReply, ContourRequest, DemInput } from '../layers/contour-layer'
import { decodeImage } from '../slope/browser-image'
import { decodeTerrariumTile } from '../slope/terrarium'
import { contourTile } from './tile'

/** The side of an elevation tile. */
const SIZE = 512
/** Decoded elevation tiles kept, 1 MB each: neighbouring map tiles read the same ones. */
const KEPT = 24

const port = self as unknown as {
  onmessage: (event: MessageEvent<ContourRequest>) => void
  postMessage: (reply: ContourReply, transfer?: Transferable[]) => void
}

// A Map keeps insertion order, so the first entry is the one used longest ago.
const decoded = new Map<string, Promise<Float32Array>>()

function elevation({ z, x, y, data }: DemInput): Promise<Float32Array> {
  const key = `${z}/${x}/${y}`
  let found = decoded.get(key)
  if (found) decoded.delete(key)
  else {
    found = decodeImage(data).then((image) => decodeTerrariumTile(image.data))
    found.catch(() => decoded.delete(key))
  }
  decoded.set(key, found)
  if (decoded.size > KEPT) decoded.delete(decoded.keys().next().value as string)
  return found
}

port.onmessage = async ({ data: { id, tile, dems } }) => {
  try {
    const tiles = new Map(
      await Promise.all(
        dems.map(async (dem) => [`${dem.x}/${dem.y}`, await elevation(dem)] as const),
      ),
    )
    const across = 2 ** (dems[0]?.z ?? 0)
    const bytes = contourTile(tile, (px, py) => {
      const x = (Math.floor(px / SIZE) + across) % across
      const values = tiles.get(`${x}/${Math.floor(py / SIZE)}`)
      const i = ((px % SIZE) + SIZE) % SIZE
      const j = ((py % SIZE) + SIZE) % SIZE
      return values?.[j * SIZE + i] ?? Number.NaN
    })
    const data = bytes.buffer as ArrayBuffer
    port.postMessage({ id, data }, [data])
  } catch (error) {
    port.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  }
}
