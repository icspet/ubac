import type { Header, Source } from 'pmtiles'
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
})
