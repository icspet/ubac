/** The terrain filter worker: elevation bytes in, painted tiles out. See `filter-layer.ts`. */
import { sharedWhileRunning } from '../recent'
import { decodeImage } from '../slope/browser-image'
import { createFilterPainter } from '../slope/filter-painter'
import { MARK } from '../slope/filter-shader'
import type { Neighbour } from '../slope/interpolate'
import { overscaleTerrarium } from '../slope/overscale'
import { CLASS_IN_RED, recolourClassTile } from '../slope/palette'
import type { FilterReply, FilterRequest, TileInput } from './filter-layer'

/** The side of an elevation tile. */
const DEM_SIZE = 512

interface FilterPort {
  onmessage: ((event: MessageEvent<FilterRequest>) => void) | null
  postMessage: (reply: FilterReply, transfer?: Transferable[]) => void
}

export function serveFilter(port: FilterPort): void {
  const canvas = new OffscreenCanvas(MARK.size, MARK.size)
  let painter: ReturnType<typeof createFilterPainter> | undefined
  canvas.addEventListener('webglcontextlost', () => port.postMessage({ type: 'lost' }))

  /** The tiles of one z13 tile arrive together: its elevation is decoded once for all of them. */
  const decoding = sharedWhileRunning<string>()

  async function upload(
    tiles: ReturnType<typeof createFilterPainter>,
    tile: TileInput,
    classes = false,
  ) {
    const { key, data, window } = tile
    if (tiles.has(key) || !data) return
    await decoding(key, async () => {
      if (window) {
        const parent = await decodeImage(data)
        tiles.upload(key, { data: overscaleTerrarium(parent, window), size: DEM_SIZE })
        return
      }
      const bytes = classes ? recolourClassTile(data, CLASS_IN_RED) : data
      const bitmap = await createImageBitmap(new Blob([bytes]), {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
      })
      try {
        tiles.upload(key, bitmap, tile.holes)
      } finally {
        bitmap.close()
      }
    })
  }

  /** The painter, made once, or undefined where the device has none: then it is said. */
  const ready = () => {
    try {
      painter ??= createFilterPainter(canvas)
    } catch (error) {
      console.warn(error)
      port.postMessage({ type: 'unsupported' })
    }
    return painter
  }

  port.onmessage = async ({ data: request }) => {
    if (request.type === 'prepare') {
      ready()
      return
    }
    if (request.type === 'lose') {
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
      return
    }
    const { id } = request
    try {
      const painter = ready()
      if (!painter) return
      const around = Object.entries(request.around) as [Neighbour, TileInput][]
      const { classes } = request
      const elevations = [request.centre, ...around.map(([, tile]) => tile)]
      for (const tile of elevations) await upload(painter, tile)
      if (classes) await upload(painter, classes, true)
      const inputs = classes ? [...elevations, classes] : elevations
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
        classes: classes?.key,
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
}
