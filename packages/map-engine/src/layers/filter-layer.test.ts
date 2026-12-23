import { describe, expect, it, vi } from 'vitest'
import type { DemData } from '../slope/dem-source'
import type { FilterView } from '../slope/filter-controls'
import {
  createFilterLayer,
  type FilterData,
  type FilterReply,
  type FilterRequest,
  type FilterWorker,
  filterWindow,
} from './filter-layer'

type Paint = (params: { url: string }, abort: AbortController) => Promise<{ data: unknown }>

const dem = (): DemData => ({ source: 'regional', dataZoom: 13, data: new ArrayBuffer(8) })
const TILE = { z: 13, x: 4110, y: 3021 }

function setup(options: { held?: Set<string>; reply?: FilterReply['type'] } = {}) {
  const held = options.held ?? new Set<string>()
  const requests: FilterRequest[] = []
  const views: FilterView[] = []
  const layers = new Set<string>()
  let tiles: string[] = []
  let paint: Paint | undefined
  let read = () => {}
  let covering = [TILE]
  let workers = 0
  const visibility: string[] = []
  const data: FilterData = {
    getDem: vi.fn(async () => dem()),
    peekDem: (t) => (held.has(`${t.x}/${t.y}`) ? dem() : undefined),
    onDemRead: (listener) => {
      read = listener
      return () => {}
    },
    coverage: vi.fn(async () => 'data' as const),
  }
  const createWorker = (): FilterWorker => {
    workers += 1
    const worker: FilterWorker = {
      onmessage: null,
      onerror: null,
      terminate: () => {},
      postMessage: (request) => {
        requests.push(request)
        if (request.type !== 'paint') {
          queueMicrotask(() => worker.onmessage?.({ data: { type: 'lost' } }))
          return
        }
        const type = options.reply ?? 'painted'
        const bitmap = { close: () => {} } as ImageBitmap
        const reply: FilterReply =
          type === 'painted'
            ? { type, id: request.id, bitmap, matched: false }
            : type === 'failed'
              ? { type, id: request.id, error: 'no' }
              : { type }
        queueMicrotask(() => worker.onmessage?.({ data: reply }))
      },
    }
    return worker
  }
  const source = {
    setTiles: (next: string[]) => {
      tiles = next
    },
  }
  const map = {
    addSource: (_: string, spec: { tiles: string[] }) => {
      tiles = spec.tiles
    },
    addLayer: (layer: { id: string }) => layers.add(layer.id),
    getLayer: (id: string) => (id === 'slope' || layers.has(id) ? {} : undefined),
    getSource: () => source,
    getStyle: () => ({ layers: [{ id: 'slope' }, { id: 'names' }] }),
    removeLayer: (id: string) => layers.delete(id),
    removeSource: () => {},
    setLayoutProperty: (_: string, __: string, value: string) => visibility.push(value),
    isSourceLoaded: () => true,
    coveringTiles: () => covering.map((canonical) => ({ canonical })),
    on: () => {},
    once: () => {},
    off: () => {},
    style: {},
  }
  const layer = createFilterLayer(map as never, {
    data,
    filter: { sectors: [] },
    onView: (view) => views.push(view),
    createWorker,
    protocols: {
      add: (_, handler) => {
        paint = handler as unknown as Paint
      },
      remove: () => {},
    },
  })
  const ask = (at = TILE) => {
    const url = (tiles[0] as string).replace('{z}/{x}/{y}', `${at.z}/${at.x}/${at.y}`)
    return (paint as Paint)({ url }, new AbortController())
  }
  return {
    layer,
    data,
    requests,
    held,
    ask,
    views,
    visibility,
    url: () => tiles[0],
    read: () => read(),
    cover: (next: (typeof TILE)[]) => {
      covering = next
    },
    workers: () => workers,
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 200))
const painted = (requests: FilterRequest[]) => requests.filter((r) => r.type === 'paint')

describe('filterWindow', () => {
  it('paints a finer tile from the window of its z13 tile', () => {
    expect(filterWindow(TILE)).toEqual({ tile: TILE, corner: [0, 0], scale: 1 })
    expect(filterWindow({ z: 15, x: 4110 * 4 + 3, y: 3021 * 4 + 1 })).toEqual({
      tile: TILE,
      corner: [384, 128],
      scale: 4,
    })
  })
})

describe('createFilterLayer', () => {
  it('reads only the tile itself and paints again when a neighbour arrives', async () => {
    const t = setup()
    await t.ask()
    expect(t.data.getDem).toHaveBeenCalledTimes(1)
    expect(painted(t.requests)[0]?.sides).toEqual([undefined, undefined, undefined, undefined])
    const first = t.url()

    t.read()
    await tick()
    expect(t.url()).toBe(first)

    // The tile to the east is read by the map or the readout.
    t.held.add(`${TILE.x + 1}/${TILE.y}`)
    t.read()
    await tick()
    expect(t.url()).not.toBe(first)
    await t.ask()
    expect(painted(t.requests)[1]?.sides.map(Boolean)).toEqual([false, false, false, true])

    // Nothing new: nothing to paint again.
    const settled = t.url()
    t.read()
    await tick()
    expect(t.url()).toBe(settled)
  })

  it('repaints on a filter change from the same elevation', async () => {
    const t = setup()
    await t.ask()
    const first = t.url()
    t.layer.setFilter({ sectors: ['N'], slopeMin: 35 })
    expect(t.url()).not.toBe(first)
    await t.ask()
    const [before, after] = painted(t.requests)
    expect(after?.uniforms.sectors).toBe(1)
    expect(before?.uniforms.sectors).toBe(0)
  })

  it('counts matched, unmatched and no data apart', async () => {
    const t = setup()
    await t.ask()
    await tick()
    expect(t.views.at(-1)).toEqual({
      tiles: { loading: 0, noData: 0, failed: 0, matched: 0, unmatched: 1 },
      distant: false,
    })
    vi.mocked(t.data.coverage).mockResolvedValue('no-data')
    t.layer.setFilter({ sectors: ['S'] })
    await t.ask()
    await tick()
    expect(t.views.at(-1)?.tiles).toMatchObject({ noData: 1, unmatched: 0 })
  })

  it('counts a tile that fails', async () => {
    const t = setup({ reply: 'failed' })
    await expect(t.ask()).rejects.toThrow('no')
    await tick()
    expect(t.views.at(-1)?.tiles).toMatchObject({ failed: 1 })
  })

  it('says part of the view is distant', async () => {
    const t = setup()
    t.cover([TILE, { z: 11, x: 1027, y: 755 }])
    await t.ask()
    await tick()
    expect(t.views.at(-1)?.distant).toBe(true)
  })

  it('hides the layer and says so with no WebGL2', async () => {
    const t = setup({ reply: 'unsupported' })
    await expect(t.ask()).rejects.toThrow()
    expect(t.views.at(-1)).toEqual({ unavailable: true })
    expect(t.visibility).toEqual(['none'])
  })

  it('forgets losses that are far apart', async () => {
    const now = vi.spyOn(Date, 'now')
    const t = setup()
    for (const minute of [1, 3, 5, 7]) {
      now.mockReturnValue(minute * 60_000)
      t.layer.lose()
      await tick()
    }
    expect(t.workers()).toBe(5)
    expect(t.views.at(-1)?.unavailable).toBeUndefined()
    now.mockRestore()
  })

  it('takes a new context when it is lost, twice, then gives up', async () => {
    const t = setup()
    const first = t.url()
    t.layer.lose()
    await tick()
    expect(t.workers()).toBe(2)
    expect(t.url()).not.toBe(first)
    await t.ask()
    t.layer.lose()
    await tick()
    t.layer.lose()
    await tick()
    expect(t.workers()).toBe(3)
    expect(t.views.at(-1)).toEqual({ unavailable: true })
  })
})
