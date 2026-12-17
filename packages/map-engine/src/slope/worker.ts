import { decodeImage, encodePng } from './browser-image'
import { type SlopeTileTiming, slopeTilePng, type TileId } from './core'

/** Main thread to worker. `bytes` is the raw DEM tile, transferred; absent when the archive has none. */
export type WorkerRequest =
  | { type: 'tile'; id: number; tile: TileId; bytes: ArrayBuffer | undefined }
  | { type: 'cancel'; id: number }

/** Worker to main thread. `png` is transferred back. */
export type WorkerResponse =
  | { id: number; png: ArrayBuffer; timing: SlopeTileTiming | undefined }
  | { id: number; error: string }

// The DOM lib types `self` as a window; this is the slice of the worker scope we use.
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage(message: WorkerResponse, transfer: Transferable[]): void
}
const scope = self as unknown as WorkerScope

const jobs = new Map<number, AbortController>()

scope.onmessage = async ({ data }) => {
  if (data.type === 'cancel') {
    jobs.get(data.id)?.abort()
    return
  }
  const { id, tile, bytes } = data
  const controller = new AbortController()
  jobs.set(id, controller)
  try {
    let timing: SlopeTileTiming | undefined
    const png = await slopeTilePng(
      tile,
      {
        getTile: async () => bytes,
        decodeImage,
        encodePng,
        onTiming: (t) => {
          timing = t
        },
      },
      controller.signal,
    )
    scope.postMessage({ id, png, timing }, [png])
  } catch (error) {
    scope.postMessage({ id, error: String(error instanceof Error ? error.message : error) }, [])
  } finally {
    jobs.delete(id)
  }
}
