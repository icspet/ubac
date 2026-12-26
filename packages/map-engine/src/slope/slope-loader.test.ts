import { describe, expect, it, vi } from 'vitest'
import type { ClassTile } from './class-source'
import type { TileId } from './core'
import type { DemData } from './dem-source'
import type { PaintJob } from './paint-worker'
import { forTheMap, slopeLoader } from './slope-loader'

const signal = new AbortController().signal
const CLASSES = new Uint8Array([1, 2, 3])
const PAINTED = new Uint8Array([9])
const dem = ({ z, x, y }: TileId): DemData => ({
  source: 'regional',
  dataZoom: z,
  data: new TextEncoder().encode(`${x}/${y}`).buffer as ArrayBuffer,
})
const nameOf = (data: DemData | undefined) =>
  data && data.source !== 'planet-overscaled' && new TextDecoder().decode(data.data)

function setup(
  options: {
    tile?: ClassTile
    getDemData?: (tile: TileId) => Promise<DemData | undefined>
    paint?: (job: PaintJob) => Promise<ArrayBuffer>
  } = {},
) {
  const getDemData = vi.fn(options.getDemData ?? (async (tile: TileId) => dem(tile)))
  const paint = vi.fn(options.paint ?? (async (_: PaintJob) => PAINTED.slice().buffer))
  const log = vi.fn()
  const found: ClassTile = options.tile ?? { coverage: 'data', data: CLASSES.slice().buffer }
  const load = slopeLoader({
    classes: { getClassTile: async () => found },
    getDemData,
    paint,
    log,
  })
  return { load, getDemData, paint, log }
}

describe('the slope tiles', () => {
  it('are the class tiles up to z12, with no elevation read', async () => {
    const { load, getDemData } = setup()
    expect(await load('ubac-slope://12/2055/1510', signal)).toEqual({ data: CLASSES, coarse: true })
    expect(getDemData).not.toHaveBeenCalled()
  })

  it('are painted from the z13 elevation from there up', async () => {
    const { load, paint } = setup()
    expect(await load('ubac-slope://13/4110/3021', signal)).toEqual({ data: PAINTED })
    const job = paint.mock.calls[0]?.[0] as PaintJob
    expect(nameOf(job.centre)).toBe('4110/3021')
    expect(Object.entries(job.around).map(([side, data]) => [side, nameOf(data)])).toEqual([
      ['north', '4110/3020'],
      ['south', '4110/3022'],
      ['west', '4109/3021'],
      ['east', '4111/3021'],
    ])
  })

  it('read only the neighbours a finer tile touches', async () => {
    const { load, getDemData, paint } = setup()
    // In the middle of its z13 tile.
    await load('ubac-slope://15/16441/12085', signal)
    expect(getDemData.mock.calls.map(([t]) => `${t.z}/${t.x}/${t.y}`)).toEqual(['13/4110/3021'])
    expect(paint.mock.calls[0]?.[0]).toMatchObject({
      base: { z: 13, x: 4110, y: 3021 },
      around: {},
    })
  })

  it('are empty where the archives have no slope, though there is elevation', async () => {
    const { load, getDemData } = setup({ tile: { coverage: 'no-data' } })
    expect((await load('ubac-slope://15/16441/12085', signal)).data).toHaveLength(0)
    expect(getDemData).not.toHaveBeenCalled()
  })

  it.each([
    ['the tile', '4110/3021'],
    ['a neighbour', '4109/3021'],
  ])('show their classes, not kept, when the elevation of %s fails', async (_, failing) => {
    const { load, paint, log } = setup({
      getDemData: async (tile) => {
        if (`${tile.x}/${tile.y}` === failing) throw new Error('503')
        return dem(tile)
      },
    })
    const tile = await load('ubac-slope://15/16440/12085', signal)
    expect(tile).toEqual({ data: CLASSES, coarse: true, keep: false })
    expect(paint).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledOnce()
  })

  it('are remembered as classes from what the map got, not from a read ahead', async () => {
    let down = true
    const { load } = setup({
      getDemData: async (tile) => {
        if (down) throw new Error('503')
        return dem(tile)
      },
    })
    const map = forTheMap(load)
    const [url, tile] = ['ubac-slope://15/16441/12085', { z: 15, x: 16441, y: 12085 }]
    await load(url, signal)
    expect(map.showsClasses(tile)).toBe(false)
    await map.load(url, signal)
    expect(map.showsClasses(tile)).toBe(true)
    expect(map.showsClasses({ ...tile, x: 16442 })).toBe(false)
    down = false
    await load(url, signal)
    expect(map.showsClasses(tile)).toBe(true)
    await map.load(url, signal)
    expect(map.showsClasses(tile)).toBe(false)
  })

  it('are painted without a neighbour that does not exist', async () => {
    const { load, paint } = setup({
      getDemData: async (tile) => (tile.x === 4109 ? undefined : dem(tile)),
    })
    expect((await load('ubac-slope://15/16440/12085', signal)).data).toEqual(PAINTED)
    expect(paint.mock.calls[0]?.[0].around).toEqual({})
  })

  it('show their classes when the worker fails, and stop when nobody waits', async () => {
    const paint = async () => Promise.reject(new Error('The slope worker failed'))
    const { load } = setup({ paint })
    expect(await load('ubac-slope://14/8220/6042', signal)).toMatchObject({ coarse: true })
    const abort = new AbortController()
    abort.abort(new Error('gone'))
    await expect(load('ubac-slope://14/8220/6042', abort.signal)).rejects.toThrow('gone')
  })
})
