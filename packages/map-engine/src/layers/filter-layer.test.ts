import { describe, expect, it, vi } from 'vitest'
import type { DemData } from '../slope/dem-source'
import type { FilterView } from '../slope/filter-controls'
import {
  createFilterLayer,
  type FilterData,
  type FilterReply,
  type FilterRequest,
  type FilterWorker,
} from './filter-layer'

type Paint = (params: { url: string }, abort: AbortController) => Promise<{ data: unknown }>

const dem = (): DemData => ({ source: 'regional', dataZoom: 13, data: new ArrayBuffer(8) })
const TILE = { z: 13, x: 4110, y: 3021 }

function setup(
  options: {
    held?: Set<string>
    reply?: Exclude<FilterReply['type'], 'missing'>
    /** The worker has dropped the textures it is asked to paint with. */
    dropped?: () => boolean
    /** The style is not there yet, and the worker has no WebGL2. */
    unstyled?: boolean
    hold?: boolean
    broken?: boolean
  } = {},
) {
  /** With `hold`, what the worker would answer, to be sent in the order a test says. */
  const held_replies: (() => void)[] = []
  const closed: number[] = []
  const events = new Map<string, () => void>()
  const held = options.held ?? new Set<string>()
  const requests: FilterRequest[] = []
  const views: FilterView[] = []
  const layers = new Set<string>()
  let tiles: string[] = []
  let spec: { minzoom?: number; maxzoom?: number } = {}
  let paint: Paint | undefined
  let read = () => {}
  let covering = [TILE]
  let workers = 0
  const visibility: string[] = []
  const ranges: number[] = []
  const data: FilterData = {
    getDem: vi.fn(async () => dem()),
    peekDem: (t) => (held.has(`${t.x}/${t.y}`) ? dem() : undefined),
    onDemRead: (listener) => {
      read = listener
      return () => {}
    },
    coverage: vi.fn(async () => 'data' as const),
    getClasses: vi.fn(async () => ({ coverage: 'data' as const, data: new ArrayBuffer(4) })),
    holes: vi.fn(async () => []),
  }
  const createWorker = (): FilterWorker => {
    workers += 1
    const worker: FilterWorker = {
      onmessage: null,
      onerror: null,
      terminate: () => {},
      postMessage: (request) => {
        requests.push(request)
        // A worker says nothing of it when all is well.
        if (request.type === 'prepare') {
          if (options.unstyled)
            queueMicrotask(() => worker.onmessage?.({ data: { type: 'unsupported' } }))
          return
        }
        // The script of the worker never arrived: it fails without having said a word.
        if (options.broken) {
          queueMicrotask(() => worker.onerror?.(new Event('error')))
          return
        }
        if (request.type !== 'paint') {
          queueMicrotask(() => worker.onmessage?.({ data: { type: 'lost' } }))
          return
        }
        const type = options.reply ?? 'painted'
        const bitmap = {
          sectors: request.uniforms.sectors,
          close: () => closed.push(request.id),
        } as unknown as ImageBitmap
        const reply: FilterReply =
          type === 'painted'
            ? { type, id: request.id, bitmap, matched: false }
            : type === 'failed'
              ? { type, id: request.id, error: 'no' }
              : { type }
        const { centre } = request
        const lost = !centre.data && options.dropped?.()
        const answer: FilterReply = lost
          ? { type: 'missing', id: request.id, keys: [centre.key] }
          : reply
        const send = () => worker.onmessage?.({ data: answer })
        if (options.hold) held_replies.push(send)
        else queueMicrotask(send)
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
    addSource: (_: string, added: { tiles: string[]; minzoom: number; maxzoom: number }) => {
      spec = added
      tiles = added.tiles
    },
    addLayer: (layer: { id: string }) => layers.add(layer.id),
    getLayer: (id: string) =>
      (id === 'slope' && !options.unstyled) || layers.has(id) ? {} : undefined,
    getSource: () => source,
    getStyle: () => ({ layers: [{ id: 'slope' }, { id: 'names' }] }),
    removeLayer: (id: string) => layers.delete(id),
    removeSource: () => {},
    setLayerZoomRange: (_: string, min: number) => ranges.push(min),
    setLayoutProperty: (_: string, __: string, value: string) => visibility.push(value),
    isSourceLoaded: () => true,
    coveringTiles: () => covering.map((canonical) => ({ canonical })),
    on: (name: string, handler: () => void) => events.set(name, handler),
    once: (name: string, handler: () => void) => events.set(name, handler),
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
    ranges,
    url: () => tiles[0],
    source: () => spec,
    read: () => read(),
    cover: (next: (typeof TILE)[]) => {
      covering = next
    },
    workers: () => workers,
    replies: held_replies,
    closed,
    added: () => layers.size,
    fire: (name: 'idle' | 'moveend' | 'style.load') => events.get(name)?.(),
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 200))
const painted = (requests: FilterRequest[]) => requests.filter((r) => r.type === 'paint')
/** The neighbours each painting was given. */
const around = (requests: FilterRequest[]) =>
  painted(requests).map((r) => (r.type === 'paint' ? Object.keys(r.around) : []))

describe('createFilterLayer', () => {
  it('paints from zoom 10, and as finely as the slope colours, up to zoom 15', () => {
    expect(setup().source()).toMatchObject({ minzoom: 10, maxzoom: 15 })
  })

  it('paints a finer tile from the z13 elevation over it and beside it', async () => {
    const t = setup()
    const base = { z: 13, x: TILE.x, y: TILE.y }
    // The north-east quarter of the z13 tile.
    const fine = { z: 14, x: base.x * 2 + 1, y: base.y * 2 }
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [1, -1],
    ] as const) {
      t.held.add(`${base.x + dx}/${base.y + dy}`)
    }
    t.cover([fine])
    await t.ask(fine)
    expect(t.data.getDem).toHaveBeenCalledWith(base, expect.anything())
    expect(t.data.coverage).toHaveBeenCalledWith(base, expect.anything())
    const [job] = painted(t.requests) as Extract<FilterRequest, { type: 'paint' }>[]
    expect(Object.keys(job?.around ?? {}).sort()).toEqual(['east', 'north', 'northEast'])
    expect(job).toMatchObject({ window: [256, 0, 256], scale: 2 })
  })

  it('reads only the tile itself and paints again when a neighbour arrives', async () => {
    const t = setup()
    await t.ask()
    expect(t.data.getDem).toHaveBeenCalledTimes(1)
    expect(around(t.requests)[0]).toEqual([])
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
    expect(around(t.requests)[1]).toEqual(['east'])

    // Nothing new: nothing to paint again.
    const settled = t.url()
    t.read()
    await tick()
    expect(t.url()).toBe(settled)
  })

  it('waits for a neighbour in view, so that the edge between them is painted at once', async () => {
    const t = setup()
    const east = { ...TILE, x: TILE.x + 1 }
    t.cover([TILE, east])
    await t.ask()
    expect(t.data.getDem).toHaveBeenCalledWith(east, expect.anything())
    expect(around(t.requests)[0]).toEqual(['east'])
  })

  it('paints without a neighbour in view that cannot be read', async () => {
    const t = setup()
    const east = { ...TILE, x: TILE.x + 1 }
    t.cover([TILE, east])
    vi.mocked(t.data.getDem).mockImplementation(async (tile) => {
      if (tile.x !== TILE.x) throw new Error('offline')
      return dem()
    })
    await t.ask()
    expect(around(t.requests)[0]).toEqual([])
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

  it('paints nothing and counts no match where flat ground is asked and there is no data', async () => {
    const t = setup()
    t.layer.setFilter({ sectors: [], slopeMax: 5 })
    vi.mocked(t.data.getDem).mockResolvedValue(undefined as never)
    expect((await t.ask()).data).toEqual(new ArrayBuffer(0))
    await tick()
    expect(painted(t.requests)).toHaveLength(0)
    expect(t.views.at(-1)?.tiles).toMatchObject({ noData: 1, matched: 0, unmatched: 0 })
  })

  it('counts a tile that fails', async () => {
    const t = setup({ reply: 'failed' })
    await expect(t.ask()).rejects.toThrow('no')
    await tick()
    expect(t.views.at(-1)?.tiles).toMatchObject({ failed: 1 })
  })

  it('says part of the view is distant', async () => {
    const t = setup()
    t.cover([TILE, { z: 9, x: 256, y: 188 }])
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

  it('has the shaders made ready before any tile, and again with a new context', async () => {
    const t = setup()
    expect(t.requests).toEqual([{ type: 'prepare' }])
    t.layer.lose()
    await tick()
    expect(t.workers()).toBe(2)
    expect(t.requests.map(({ type }) => type)).toEqual(['prepare', 'lose', 'prepare'])
  })

  it('adds no layer when it hears of no WebGL2 before the style is there', async () => {
    const t = setup({ unstyled: true })
    await tick()
    t.fire('style.load')
    expect(t.added()).toBe(0)
    expect(t.views.at(-1)).toEqual({ unavailable: true })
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

  it('never lets a late reply leave the old filter on the map', async () => {
    const t = setup({ hold: true })
    const old = t.ask()
    await tick()
    t.layer.setFilter({ sectors: ['N'] })
    const next = t.ask()
    await tick()
    // The newer job ends first.
    t.replies[1]?.()
    await next
    t.replies[0]?.()
    await tick()
    t.replies[2]?.()
    const late = (await old).data as { sectors: number }
    expect(late.sectors).toBe(1)
    expect(t.closed).toEqual([1])
  })

  it.each([
    ['all', [{ z: 13, x: 4200, y: 3100 }]],
    ['half', [TILE, { z: 13, x: 4200, y: 3100 }]],
  ])('says nothing matches only of ground it has read, with %s of it new', async (_, next) => {
    const t = setup()
    await t.ask()
    await tick()
    expect(t.views.at(-1)?.tiles).toMatchObject({ loading: 0, unmatched: 1 })
    t.cover(next)
    t.fire('moveend')
    expect(t.views.at(-1)?.tiles?.loading).toBeGreaterThan(0)
    await t.ask(next.at(-1))
    await tick()
    expect(t.views.at(-1)?.tiles).toMatchObject({ loading: 0, unmatched: next.length })
  })

  it('stops loading when the map is idle and a tile was never asked for', async () => {
    const t = setup()
    t.cover([TILE, { z: 13, x: 4200, y: 3100 }])
    await t.ask()
    await tick()
    t.fire('idle')
    expect(t.views.at(-1)?.tiles).toMatchObject({ loading: 0, unmatched: 0 })
  })

  it('is not left loading by tiles with no data or that failed', async () => {
    const none = setup()
    vi.mocked(none.data.coverage).mockResolvedValue('no-data')
    await none.ask()
    await tick()
    expect(none.views.at(-1)?.tiles).toMatchObject({ loading: 0, noData: 1 })
    const failed = setup({ reply: 'failed' })
    await expect(failed.ask()).rejects.toThrow()
    await tick()
    expect(failed.views.at(-1)?.tiles).toMatchObject({ loading: 0, failed: 1 })
  })

  it('says the filter could not be loaded when the worker never starts', async () => {
    const t = setup({ broken: true })
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(t.ask()).rejects.toThrow()
      await tick()
    }
    expect(t.views.at(-1)).toEqual({ unavailable: true, notLoaded: true })
  })

  it('waits for the tiles on their way before painting for a neighbour', async () => {
    const t = setup({ hold: true })
    const first = t.ask()
    await tick()
    t.replies[0]?.()
    await first
    const second = t.ask({ ...TILE, x: TILE.x + 5 })
    await tick()
    const url = t.url()
    t.held.add(`${TILE.x + 1}/${TILE.y}`)
    t.read()
    await tick()
    expect(t.url()).toBe(url)
    t.replies[1]?.()
    await second
    await tick()
    await tick()
    expect(t.url()).not.toBe(url)
  })

  it('does not send again the elevation the worker has painted with', async () => {
    const { ask, layer, requests, data } = setup()
    await ask()
    layer.setFilter({ sectors: ['N'] })
    await ask()
    const [first, second] = painted(requests) as Extract<FilterRequest, { type: 'paint' }>[]
    expect(first?.centre.data).toBeDefined()
    expect(second?.centre).toEqual({ key: first?.centre.key })
    expect(data.getDem).toHaveBeenCalledTimes(1)
  })

  it('sends it again when the worker has dropped it', async () => {
    const { ask, layer, requests } = setup({ dropped: () => true })
    await ask()
    layer.setFilter({ sectors: ['N'] })
    await ask()
    const sent = painted(requests) as Extract<FilterRequest, { type: 'paint' }>[]
    expect(sent.map(({ centre }) => centre.data !== undefined)).toEqual([true, false, true])
  })

  it('asks the map once for the tiles in view, until it moves', async () => {
    const { ask, cover, fire, views } = setup()
    await ask()
    await tick()
    cover([TILE, { ...TILE, x: TILE.x + 1 }])
    await ask()
    await tick()
    expect(views.at(-1)?.tiles?.loading).toBe(0)
    fire('moveend')
    expect(views.at(-1)?.tiles?.loading).toBe(1)
  })

  const FAR = { z: 11, x: 1027, y: 755 }
  type Job = Extract<FilterRequest, { type: 'paint' }>

  it('paints a tile under z13 from its class tile and the elevation of its own zoom', async () => {
    const t = setup()
    t.cover([FAR])
    t.layer.setFilter({ sectors: [], slopeMin: 30, slopeMax: 45 })
    await t.ask(FAR)
    await tick()
    expect(t.data.getClasses).toHaveBeenCalledWith(FAR, expect.anything())
    expect(t.data.getDem).toHaveBeenCalledWith(FAR, expect.anything())
    expect(t.data.coverage).not.toHaveBeenCalled()
    const [job] = painted(t.requests) as Job[]
    expect(job).toMatchObject({ window: [0, 0, 512], scale: 2 })
    expect(job?.classes?.data).toBeDefined()
    // The limits are the classes': none is asked of the coarse slope.
    expect(job?.uniforms).toMatchObject({ classMin: 1, classMax: 4, slopeMin: -1, slopeMax: -1 })
    expect(t.views.at(-1)?.estimate).toBe(true)
  })

  it('says nothing of an estimate from z13 up, and asks for no classes', async () => {
    const t = setup()
    await t.ask()
    await tick()
    expect(t.data.getClasses).not.toHaveBeenCalled()
    expect((painted(t.requests) as Job[])[0]?.classes).toBeUndefined()
    expect(t.views.at(-1)).not.toHaveProperty('estimate')
  })

  it('has no data under z13 where there is no class tile, whatever the elevation', async () => {
    const t = setup()
    vi.mocked(t.data.getClasses).mockResolvedValue({ coverage: 'no-data' })
    t.cover([FAR])
    expect((await t.ask(FAR)).data).toEqual(new ArrayBuffer(0))
    await tick()
    expect(painted(t.requests)).toHaveLength(0)
    expect(t.views.at(-1)?.tiles).toMatchObject({ noData: 1, matched: 0, unmatched: 0 })
  })

  it('fails a tile under z13 whose class tile cannot be read, and paints nothing', async () => {
    const t = setup()
    vi.mocked(t.data.getClasses).mockRejectedValue(new Error('offline'))
    t.cover([FAR])
    await expect(t.ask(FAR)).rejects.toThrow('offline')
    await tick()
    expect(painted(t.requests)).toHaveLength(0)
    expect(t.views.at(-1)?.tiles).toMatchObject({ failed: 1 })
  })

  it('repaints a tile under z13 on a filter change with nothing read again', async () => {
    const t = setup()
    t.cover([FAR])
    await t.ask(FAR)
    t.layer.setFilter({ sectors: ['N'] })
    await t.ask(FAR)
    expect(t.data.getClasses).toHaveBeenCalledTimes(1)
    expect(t.data.getDem).toHaveBeenCalledTimes(1)
    const [first, second] = painted(t.requests) as Job[]
    expect(second?.classes).toEqual({ key: first?.classes?.key })
  })

  const FLAT = { sectors: [], slopeMax: 5 }

  it('reads and paints nothing under z13 for a maximum below 30, and calls that ground distant', async () => {
    const t = setup()
    t.cover([TILE, FAR])
    t.layer.setFilter(FLAT)
    expect((await t.ask(FAR)).data).toEqual(new ArrayBuffer(0))
    expect(t.data.getClasses).not.toHaveBeenCalled()
    expect(t.data.getDem).not.toHaveBeenCalled()
    await t.ask()
    await tick()
    expect(painted(t.requests)).toHaveLength(1)
    expect(t.views.at(-1)).toEqual({
      tiles: { loading: 0, noData: 0, failed: 0, matched: 0, unmatched: 1 },
      distant: true,
    })
  })

  it('shows its layer from z13 under a maximum below 30, and from z10 otherwise', () => {
    const t = setup()
    t.layer.setFilter(FLAT)
    t.layer.setFilter({ sectors: [], slopeMin: 30 })
    expect(t.ranges).toEqual([13, 10])
  })

  // MapLibre draws a painted ancestor, or painted children, over a tile it has no picture of.
  const OVER = { z: 12, x: TILE.x >> 1, y: TILE.y >> 1 }
  const offline = async (tile: { z: number }) => {
    if (tile.z === 13) throw new Error('offline')
    return dem()
  }

  it('says estimate where a tile from z13 failed and one from far out stands in', async () => {
    const t = setup()
    vi.mocked(t.data.getDem).mockImplementation(offline)
    await expect(t.ask()).rejects.toThrow('offline')
    await tick()
    expect(t.views.at(-1)).not.toHaveProperty('estimate')
    await t.ask(OVER)
    await tick()
    expect(t.views.at(-1)?.estimate).toBe(true)
    expect(t.views.at(-1)?.tiles).toMatchObject({ failed: 1 })
  })

  it('says estimate while a tile from z13 loads over one painted from far out', async () => {
    const t = setup({ hold: true })
    t.cover([OVER])
    const far = t.ask(OVER)
    await tick()
    t.replies[0]?.()
    await far
    t.cover([TILE])
    t.fire('moveend')
    void t.ask()
    await tick()
    expect(t.views.at(-1)?.tiles?.loading).toBeGreaterThan(0)
    expect(t.views.at(-1)?.estimate).toBe(true)
  })

  it('says estimate while a far tile loads over the finer ones painted from far out', async () => {
    const t = setup()
    t.cover([OVER])
    await t.ask(OVER)
    await tick()
    t.cover([{ z: 11, x: OVER.x >> 1, y: OVER.y >> 1 }])
    t.fire('moveend')
    expect(t.views.at(-1)?.estimate).toBe(true)
  })

  it('keeps saying estimate from far out while a changed filter is painted', async () => {
    const t = setup()
    t.cover([FAR])
    await t.ask(FAR)
    await tick()
    const before = t.views.length
    t.layer.setFilter({ sectors: ['N'] })
    void t.ask(FAR)
    await tick()
    const since = t.views.slice(before)
    expect(since.length).toBeGreaterThan(0)
    expect(since.map(({ estimate }) => estimate)).toEqual(since.map(() => true))
  })

  it('claims no estimate before a far tile is painted, nor for one with no data', async () => {
    const t = setup()
    vi.mocked(t.data.getClasses).mockResolvedValue({ coverage: 'no-data' })
    t.cover([FAR])
    t.fire('moveend')
    t.fire('idle')
    await t.ask(FAR)
    await tick()
    t.layer.setFilter({ sectors: ['N'] })
    await t.ask(FAR)
    await tick()
    expect(t.views.length).toBeGreaterThan(1)
    expect(t.views.filter(({ estimate }) => estimate)).toEqual([])
  })

  it('says nothing of an estimate where no far tile was painted', async () => {
    const t = setup()
    vi.mocked(t.data.getClasses).mockResolvedValue({ coverage: 'no-data' })
    t.cover([FAR])
    await t.ask(FAR)
    await tick()
    expect(t.views.at(-1)).not.toHaveProperty('estimate')
    vi.mocked(t.data.getClasses).mockRejectedValue(new Error('offline'))
    t.layer.setFilter({ sectors: ['N'] })
    await expect(t.ask(FAR)).rejects.toThrow()
    await tick()
    expect(t.views.at(-1)).not.toHaveProperty('estimate')
  })
})
