import { readFileSync } from 'node:fs'
import { PMTiles, type Source } from 'pmtiles'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type ClassArchive,
  type CoverageEvent,
  classArchiveUrl,
  createClassSource,
  DEFAULT_SLOPE_BASE_URL,
  parseClassUrl,
} from './class-source'

const ANETO = { z: 13, x: 4110, y: 3021 }
const TARBES = { z: 13, x: 4097, y: 3002 }
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

/** An archive that holds the tiles listed in `tiles`, keyed `z/x/y`. */
function fakeArchive(tiles: Record<string, ArrayBuffer> = {}) {
  const archive = {
    getHeader: vi.fn(async () => ({})),
    getZxy: vi.fn(async (z: number, x: number, y: number, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      const data = tiles[`${z}/${x}/${y}`]
      return data ? { data } : undefined
    }),
  }
  return archive satisfies ClassArchive
}

function sourceWith(archives: Record<string, ClassArchive>) {
  const opened: string[] = []
  const events: CoverageEvent[] = []
  const source = createClassSource({
    baseUrl: '/slope-data/',
    openArchive: (url) => {
      opened.push(url)
      const archive = archives[url]
      if (!archive) throw new Error(`No fake archive at ${url}`)
      return archive
    },
  })
  source.onCoverage((e) => events.push(e))
  return { source, opened, events }
}

const ARCHIVE = '/slope-data/slope-6-32-23.pmtiles'

describe('parseClassUrl', () => {
  it('reads z, x and y', () => {
    expect(parseClassUrl('ubac-slope://13/4110/3021')).toEqual(ANETO)
  })

  it('rejects other shapes, tiles outside the zoom and zooms above the region archive', () => {
    expect(() => parseClassUrl('ubac-slope://13/4110')).toThrow()
    expect(() => parseClassUrl('pmtiles://13/4110/3021')).toThrow()
    expect(() => parseClassUrl('ubac-slope://8/256/0')).toThrow()
    expect(() => parseClassUrl('ubac-slope://5/16/11')).toThrow()
    expect(() => parseClassUrl('ubac-slope://7/64/47')).toThrow()
  })
})

describe('classArchiveUrl', () => {
  it('names the z6 region archive of the tile', () => {
    expect(classArchiveUrl('/slope-data/', ANETO)).toBe(ARCHIVE)
    expect(classArchiveUrl('/slope-data/', { z: 8, x: 128, y: 94 })).toBe(ARCHIVE)
    expect(classArchiveUrl('/slope-data/', { z: 6, x: 33, y: 22 })).toBe(
      '/slope-data/slope-6-33-22.pmtiles',
    )
  })

  it('adds the missing slash and keeps an absolute base', () => {
    expect(classArchiveUrl('/slope-data', ANETO)).toBe(ARCHIVE)
    expect(classArchiveUrl('https://tiles.example/slope/', ANETO)).toBe(
      'https://tiles.example/slope/slope-6-32-23.pmtiles',
    )
  })

  it('defaults to the folder the dev and preview servers serve', () => {
    expect(DEFAULT_SLOPE_BASE_URL).toBe('/slope-data/')
  })
})

describe('createClassSource', () => {
  it('returns the tile bytes untouched and reports data', async () => {
    const bytes = new ArrayBuffer(16)
    const { source, events } = sourceWith({ [ARCHIVE]: fakeArchive({ '13/4110/3021': bytes }) })
    expect(await source.load('ubac-slope://13/4110/3021')).toBe(bytes)
    expect(events).toEqual([{ tile: ANETO, coverage: 'data' }])
  })

  it('returns an empty (transparent) tile and reports no data for a missing tile', async () => {
    const { source, events } = sourceWith({ [ARCHIVE]: fakeArchive() })
    const data = await source.load('ubac-slope://13/4110/3021')
    expect(data.byteLength).toBe(0)
    expect(events).toEqual([{ tile: ANETO, coverage: 'no-data' }])
    expect(await source.getClassTile(ANETO)).toEqual({ coverage: 'no-data' })
  })

  it('opens one archive per region and reuses it', async () => {
    const pyrenees = fakeArchive()
    const other = fakeArchive()
    const { source, opened } = sourceWith({
      [ARCHIVE]: pyrenees,
      '/slope-data/slope-6-33-22.pmtiles': other,
    })
    await source.load('ubac-slope://13/4110/3021')
    await source.load('ubac-slope://12/2055/1510')
    await source.load('ubac-slope://8/133/89')
    expect(opened).toEqual([ARCHIVE, '/slope-data/slope-6-33-22.pmtiles'])
    expect(pyrenees.getZxy).toHaveBeenCalledTimes(2)
  })

  it('treats a 404 on the archive as no data and does not ask again', async () => {
    const archive = fakeArchive()
    archive.getHeader.mockRejectedValue(new Error('Bad response code: 404'))
    const { source, opened, events } = sourceWith({ [ARCHIVE]: archive })
    expect((await source.load('ubac-slope://13/4110/3021')).byteLength).toBe(0)
    expect((await source.load('ubac-slope://13/4111/3021')).byteLength).toBe(0)
    expect(opened).toHaveLength(1)
    expect(archive.getHeader).toHaveBeenCalledTimes(1)
    expect(archive.getZxy).not.toHaveBeenCalled()
    expect(events.map((e) => e.coverage)).toEqual(['no-data', 'no-data'])
  })

  it('rejects on a network error or a 5xx, then opens the archive afresh', async () => {
    for (const failure of [new TypeError('Failed to fetch'), new Error('Bad response code: 503')]) {
      const archive = fakeArchive({ '13/4110/3021': new ArrayBuffer(4) })
      archive.getHeader.mockRejectedValueOnce(failure)
      const { source, opened, events } = sourceWith({ [ARCHIVE]: archive })
      await expect(source.load('ubac-slope://13/4110/3021')).rejects.toBe(failure)
      expect(events).toEqual([{ tile: ANETO, coverage: 'error' }])
      // PMTiles keeps a failed header read for good, so the retry needs a new instance.
      expect((await source.load('ubac-slope://13/4110/3021')).byteLength).toBe(4)
      expect(opened).toEqual([ARCHIVE, ARCHIVE])
    }
  })

  it('rejects when the tile read fails, rather than painting it empty', async () => {
    const archive = fakeArchive()
    archive.getZxy.mockRejectedValueOnce(new Error('Bad response code: 404'))
    const { source, events } = sourceWith({ [ARCHIVE]: archive })
    await expect(source.load('ubac-slope://13/4110/3021')).rejects.toThrow('404')
    // The layer's failed read is reported as `error`: MapLibre will not retry the tile.
    expect(events).toEqual([{ tile: ANETO, coverage: 'error' }])
  })

  it('does not report `error` for a failed coverage read, which the checker handles itself', async () => {
    const archive = fakeArchive()
    archive.getZxy.mockRejectedValueOnce(new Error('network'))
    const { source, events } = sourceWith({ [ARCHIVE]: archive })
    await expect(source.getClassTile(ANETO)).rejects.toThrow('network')
    expect(events).toEqual([])
  })

  it('shares one in-flight read between the layer and a coverage check', async () => {
    let release: () => void = () => {}
    const archive = fakeArchive({ '13/4110/3021': new ArrayBuffer(4) })
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const original = archive.getZxy.getMockImplementation()
    archive.getZxy.mockImplementation(async (...args) => {
      await gate
      return original?.(...args)
    })
    const { source } = sourceWith({ [ARCHIVE]: archive })
    const layer = source.load('ubac-slope://13/4110/3021')
    const check = source.getClassTile(ANETO)
    const zoomed = source.load('ubac-slope://14/8220/6042')
    release()
    expect((await check).coverage).toBe('data')
    expect((await layer).byteLength).toBe(4)
    expect((await zoomed).byteLength).toBe(4)
    expect(archive.getZxy).toHaveBeenCalledTimes(1)
  })

  it('reads again once the shared read has finished', async () => {
    const archive = fakeArchive({ '13/4110/3021': new ArrayBuffer(4) })
    const { source } = sourceWith({ [ARCHIVE]: archive })
    await source.getClassTile(ANETO)
    await source.getClassTile(ANETO)
    expect(archive.getZxy).toHaveBeenCalledTimes(2)
  })

  it('keeps a shared read going for the caller that still waits when the other aborts', async () => {
    let release: () => void = () => {}
    const archive = fakeArchive({ '13/4110/3021': new ArrayBuffer(4) })
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const original = archive.getZxy.getMockImplementation()
    archive.getZxy.mockImplementation(async (...args) => {
      await gate
      return original?.(...args)
    })
    const { source } = sourceWith({ [ARCHIVE]: archive })
    const controller = new AbortController()
    const aborted = source.getClassTile(ANETO, controller.signal)
    const waiting = source.getClassTile(ANETO)
    controller.abort()
    await expect(aborted).rejects.toThrow()
    release()
    expect((await waiting).coverage).toBe('data')
  })

  it('rejects an aborted request without reporting coverage', async () => {
    const { source, events } = sourceWith({ [ARCHIVE]: fakeArchive() })
    const controller = new AbortController()
    controller.abort()
    await expect(source.load('ubac-slope://13/4110/3021', controller.signal)).rejects.toThrow()
    expect(events).toEqual([])
  })

  it('reads a tile above z13 from its z13 parent, which MapLibre overzooms', async () => {
    const bytes = new ArrayBuffer(16)
    const { source, events } = sourceWith({ [ARCHIVE]: fakeArchive({ '13/4110/3021': bytes }) })
    expect(await source.getClassTile({ z: 15, x: 4110 * 4 + 3, y: 3021 * 4 + 1 })).toEqual({
      coverage: 'data',
      data: bytes,
    })
    expect(events).toEqual([{ tile: ANETO, coverage: 'data' }])
  })

  it('rejects a tile below Zp instead of calling it no data', async () => {
    const { source, opened, events } = sourceWith({ [ARCHIVE]: fakeArchive() })
    await expect(source.getClassTile({ z: 5, x: 16, y: 11 })).rejects.toThrow(/below/)
    await expect(source.getClassTile({ z: 7, x: 64, y: 47 })).rejects.toThrow(/below/)
    expect(opened).toEqual([])
    expect(events).toEqual([])
  })

  it('still returns the tile when a coverage listener throws', async () => {
    const bytes = new ArrayBuffer(4)
    const { source, events } = sourceWith({ [ARCHIVE]: fakeArchive({ '13/4110/3021': bytes }) })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    source.onCoverage(() => {
      throw new Error('listener bug')
    })
    source.onCoverage((e) => events.push(e))
    expect(await source.load('ubac-slope://13/4110/3021')).toBe(bytes)
    expect(events).toHaveLength(2)
    expect(errors).toHaveBeenCalledOnce()
    errors.mockRestore()
  })

  it('stops reporting to a listener once it unsubscribes', async () => {
    const source = createClassSource({ openArchive: () => fakeArchive() })
    const seen: CoverageEvent[] = []
    const stop = source.onCoverage((e) => seen.push(e))
    await source.load('ubac-slope://13/4110/3021')
    stop()
    await source.load('ubac-slope://13/4110/3021')
    expect(seen).toHaveLength(1)
  })
})

describe('createClassSource on the committed fixture archive', () => {
  const file = readFileSync(
    new URL('../../../../apps/web/e2e/fixtures/slope/slope-6-32-23.pmtiles', import.meta.url),
  )
  const fileSource: Source = {
    getKey: () => 'fixture',
    getBytes: async (offset, length) => ({
      data: file.buffer.slice(file.byteOffset + offset, file.byteOffset + offset + length),
    }),
  }
  const fixture = () =>
    sourceWith({ [ARCHIVE]: new PMTiles(fileSource) as unknown as ClassArchive })

  it('reads the Aneto tile as a PNG and the flat Tarbes tile as data', async () => {
    const { source, events } = fixture()
    const aneto = new Uint8Array(await source.load('ubac-slope://13/4110/3021'))
    expect([...aneto.subarray(0, 4)]).toEqual(PNG_SIGNATURE)
    const tarbes = new Uint8Array(await source.load('ubac-slope://13/4097/3002'))
    expect([...tarbes.subarray(0, 4)]).toEqual(PNG_SIGNATURE)
    expect(events).toEqual([
      { tile: ANETO, coverage: 'data' },
      { tile: TARBES, coverage: 'data' },
    ])
  })

  it('reads the pyramid down to z8 and nothing below the Tarbes tile', async () => {
    const { source } = fixture()
    expect((await source.getClassTile({ z: 8, x: 128, y: 94 })).coverage).toBe('data')
    expect((await source.getClassTile({ z: 12, x: 2048, y: 1501 })).coverage).toBe('no-data')
    expect((await source.getClassTile({ z: 13, x: 4112, y: 3021 })).coverage).toBe('no-data')
  })

  it('reads a z14 tile over the Aneto as data', async () => {
    const { source } = fixture()
    expect((await source.getClassTile({ z: 14, x: 8221, y: 6043 })).coverage).toBe('data')
  })
})

describe('createClassSource over HTTP with PMTiles', () => {
  afterEach(() => vi.unstubAllGlobals())

  const httpSource = () =>
    sourceWith({ [ARCHIVE]: new PMTiles(`http://localhost${ARCHIVE}`) as unknown as ClassArchive })

  it('recognises the 404 PMTiles reports for a missing archive', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    )
    const { source, events } = httpSource()
    expect((await source.load('ubac-slope://13/4110/3021')).byteLength).toBe(0)
    expect(events).toEqual([{ tile: ANETO, coverage: 'no-data' }])
  })

  it('rejects a 500 so MapLibre can try again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    )
    const { source, events } = httpSource()
    await expect(source.load('ubac-slope://13/4110/3021')).rejects.toThrow('500')
    expect(events).toEqual([{ tile: ANETO, coverage: 'error' }])
  })
})
