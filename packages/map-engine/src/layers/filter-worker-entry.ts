/** The terrain filter worker: elevation bytes in, painted tiles out. See `filter-layer.ts`. */
import { decodeImage } from '../slope/browser-image'
import { createFilterPainter } from '../slope/filter-painter'
import { MARK } from '../slope/filter-shader'
import type { Neighbour } from '../slope/interpolate'
import { overscaleTerrarium } from '../slope/overscale'
import type { FilterReply, FilterRequest, TileInput } from './filter-layer'

/** The side of an elevation tile. */
const DEM_SIZE = 512
const port = self as unknown as {
  onmessage: (event: MessageEvent<FilterRequest>) => void
  postMessage: (reply: FilterReply, transfer?: Transferable[]) => void
}

const canvas = new OffscreenCanvas(MARK.size, MARK.size)
let painter: ReturnType<typeof createFilterPainter> | undefined
canvas.addEventListener('webglcontextlost', () => port.postMessage({ type: 'lost' }))

async function upload(tiles: ReturnType<typeof createFilterPainter>, tile: TileInput) {
  if (tiles.has(tile.key) || !tile.data) return
  if (tile.window) {
    const parent = await decodeImage(tile.data)
    tiles.upload(tile.key, { data: overscaleTerrarium(parent, tile.window), size: DEM_SIZE })
    return
  }
  const bitmap = await createImageBitmap(new Blob([tile.data]), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  tiles.upload(tile.key, bitmap)
  bitmap.close()
}

port.onmessage = async ({ data: request }) => {
  if (request.type === 'lose') {
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    return
  }
  const { id } = request
  try {
    try {
      painter ??= createFilterPainter(canvas)
    } catch (error) {
      console.warn(error)
      port.postMessage({ type: 'unsupported' })
      return
    }
    const around = Object.entries(request.around) as [Neighbour, TileInput][]
    const inputs = [request.centre, ...around.map(([, tile]) => tile)]
    for (const tile of inputs) await upload(painter, tile)
    // Asked once all are in: while one is decoded, other tiles bring theirs and may push these out.
    // Painted without a side, the ground along that edge would come out less steep than it is.
    const has = painter.has
    const keys = inputs.filter((tile) => !has(tile.key)).map((tile) => tile.key)
    if (keys.length > 0) {
      port.postMessage({ type: 'missing', id, keys })
      return
    }
    const { bitmap, matched } = await painter.paint({
      centre: request.centre.key,
      around: Object.fromEntries(around.map(([name, tile]) => [name, tile.key])),
      uniforms: request.uniforms,
      window: request.window,
      scale: request.scale,
    })
    port.postMessage({ type: 'painted', id, bitmap, matched }, [bitmap])
  } catch (error) {
    port.postMessage({
      type: 'failed',
      id,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
