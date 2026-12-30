import { describe, expect, it } from 'vitest'
import { tileOf } from '../../../basemap-build/src/fixture'
import { encodeLines, encodePolygons, square } from '../fixtures/encode-tile'
import { glacierReader } from './at-point'

const [LNG, LAT] = [0.6495, 42.6385]
const at = { lng: LNG, lat: LAT }
const tile = tileOf(LAT, LNG, 14)
/** Where the point falls in its tile, in tile units. */
const n = 2 ** 14
const px = (((LNG + 180) / 360) * n - tile.x) * 4096
const py = (((1 - Math.asinh(Math.tan((LAT * Math.PI) / 180)) / Math.PI) / 2) * n - tile.y) * 4096
const around = (r: number) =>
  square(Math.round(px - r), Math.round(py - r), Math.round(px + r), Math.round(py + r))

/** A reader whose Pyrenees archive holds `data` for the tile of the point, and no Alps one. */
function reader(data: Uint8Array | undefined, fail?: Error) {
  const asked: string[] = []
  const read = glacierReader({
    openArchive: (url) => ({
      getHeader: async () => {
        if (fail) throw fail
      },
      getZxy: async (z, x, y) => {
        asked.push(`${url} ${z}/${x}/${y}`)
        if (fail) throw fail
        if (!url.includes('pyrenees') || !data) return undefined
        return { data: data.slice().buffer as ArrayBuffer }
      },
    }),
  })
  return { read, asked }
}

const areas = (...parts: [number, number][][]) =>
  encodePolygons('glacier_area', [{ tags: {}, parts }])

describe('glacierReader', () => {
  it('finds a point on a glacier, at the finest zoom of the archive', async () => {
    const { read, asked } = reader(areas(around(100)))
    expect(await read(at)).toBe(true)
    expect(asked[0]).toContain(`ubac-muntanya-pyrenees.pmtiles 14/${tile.x}/${tile.y}`)
  })

  it('does not find one beside the outline, or in a hole of it (a nunatak)', async () => {
    const beside = areas(square(0, 0, 1, 1))
    expect(await reader(beside).read(at)).toBe(false)
    expect(await reader(areas(around(100), around(10))).read(at)).toBe(false)
  })

  it('finds nothing in an archive built without glacier areas', async () => {
    const names = encodeLines('glacier', [{ tags: { name: 'Aneto' }, parts: [around(100)] }])
    expect(await reader(names).read(at)).toBe(false)
    expect(await reader(undefined).read(at)).toBe(false)
  })

  it('takes a missing archive in silence', async () => {
    expect(await reader(undefined, new Error('Bad response code: 404')).read(at)).toBe(false)
  })

  it('does not take a tile that answers 404 for ground without ice', async () => {
    const read = glacierReader({
      openArchive: () => ({
        getHeader: async () => {},
        getZxy: async () => {
          throw new Error('Bad response code: 404')
        },
      }),
    })
    await expect(read(at)).rejects.toThrow(/glacier.*404/i)
  })

  it('finds the ice of one region although the other cannot be read', async () => {
    const read = glacierReader({
      openArchive: (url) => ({
        getHeader: async () => {},
        getZxy: async () => {
          if (!url.includes('pyrenees')) throw new Error('Bad response code: 500')
          return { data: areas(around(100)).slice().buffer as ArrayBuffer }
        },
      }),
    })
    expect(await read(at)).toBe(true)
  })

  it('reports any other failure, naming the tile', async () => {
    const { read } = reader(undefined, new Error('Bad response code: 500'))
    await expect(read(at)).rejects.toThrow(/glacier.*14\/.*500/i)
  })
})
