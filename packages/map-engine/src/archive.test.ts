import { EtagMismatch, type Header, type Source } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { openArchive } from './archive'

/** A source that fails with each of these in turn, and then for lack of an archive. */
function failing(...messages: string[]) {
  const asked: number[] = []
  const source: Source = {
    getKey: () => 'archive',
    getBytes: async (offset) => {
      asked.push(offset)
      throw new Error(messages[asked.length - 1] ?? 'no more')
    },
  }
  return { asked, source }
}

describe('openArchive', () => {
  it('asks again for the index of an archive after a failed read', async () => {
    const { asked, source } = failing('Failed to fetch', 'Bad response code: 503')
    const archive = openArchive(source)
    await expect(archive.getHeader()).rejects.toThrow('Failed to fetch')
    await expect(archive.getHeader()).rejects.toThrow('503')
    expect(asked).toHaveLength(2)
  })

  it('shares a read on its way, also one that fails', async () => {
    const { asked, source } = failing('Failed to fetch')
    const archive = openArchive(source)
    await Promise.allSettled([archive.getHeader(), archive.getHeader()])
    expect(asked).toHaveLength(1)
  })

  it('does not ask twice for an archive that does not exist', async () => {
    const { asked, source } = failing('Bad response code: 404')
    const archive = openArchive(source)
    await expect(archive.getHeader()).rejects.toThrow('404')
    await expect(archive.getHeader()).rejects.toThrow('404')
    expect(asked).toHaveLength(1)
  })

  it.each(['Failed to fetch', 'Bad response code: 404'])(
    'asks again for a page of the index that failed with "%s"',
    async (message) => {
      const { asked, source } = failing(message, message)
      const { cache } = openArchive(source)
      const page = () => cache.getDirectory(source, 200, 50, {} as Header)
      await expect(page()).rejects.toThrow(message)
      await expect(page()).rejects.toThrow(message)
      expect(asked).toEqual([200, 200])
    },
  )

  it('reads a file that changed again, although the first try to read its new header failed', async () => {
    // An archive with one tile, z0, as PMTiles lays it out.
    const file = new Uint8Array(200)
    file.set(new TextEncoder().encode('PMTiles'))
    file[7] = 3
    const view = new DataView(file.buffer)
    for (const [at, value] of [
      [8, 127],
      [16, 5],
      [40, 132],
      [56, 150],
      [64, 1],
    ] as const) {
      view.setUint32(at, value, true)
    }
    file.set([1, 1, 2], 97)
    file.set([1, 0, 1, 1, 1], 127)
    let version = 'a'
    let down = false
    const archive = openArchive({
      getKey: () => 'archive',
      getBytes: async (offset, length, _signal, etag) => {
        if (down && offset === 0) throw new Error('Failed to fetch')
        if (etag && etag !== version) throw new EtagMismatch('changed')
        return { data: file.buffer.slice(offset, offset + length), etag: version }
      },
    })
    const read = () => archive.getZxy(0, 0, 0)
    expect(await read()).toBeDefined()
    version = 'b'
    down = true
    await expect(read()).rejects.toThrow('Failed to fetch')
    down = false
    expect(await read()).toBeDefined()
    version = 'c'
    expect(await read()).toBeDefined()
  })
})
