import { EtagMismatch, type RangeResponse, type Source } from 'pmtiles'

/** The two letters every PMTiles archive begins with, which PMTiles itself looks for. */
const isArchive = ({ data }: RangeResponse) => {
  const [p, m] = new Uint8Array(data, 0, Math.min(2, data.byteLength))
  return p === 0x50 && m === 0x4d
}

/**
 * Wraps an archive so that everything inside its first `bytes` comes from one read. PMTiles reads
 * the header, then the metadata, then a directory, each after the other, before the first tile. In
 * an archive that keeps them together at the start, one read saves the other round trips.
 */
export function readHeadOnce(source: Source, bytes: number): Source {
  let head: Promise<RangeResponse> | undefined

  const readHead = () => {
    if (head) return head
    // No signal: the reads that share it can be given up one by one.
    const read = source.getBytes(0, bytes)
    head = read
    const forget = () => {
      if (head === read) head = undefined
    }
    // An answer can arrive well and be something else: an error in words, or a page of a proxy.
    read.then((answer) => isArchive(answer) || forget(), forget)
    return read
  }

  return {
    getKey: () => source.getKey(),
    async getBytes(offset, length, signal, etag) {
      if (offset + length > bytes) {
        const seen = head
        try {
          return await source.getBytes(offset, length, signal, etag)
        } catch (error) {
          // The file has changed. PMTiles reads the header again, and it must be the new one. A
          // read that finds out late leaves alone the head that another one has already replaced.
          if (error instanceof EtagMismatch && head === seen) head = undefined
          throw error
        }
      }
      const read = await readHead()
      signal?.throwIfAborted()
      if (etag && read.etag && read.etag !== etag)
        throw new EtagMismatch(`${source.getKey()} changed while it was being read`)
      return { ...read, data: read.data.slice(offset, offset + length) }
    },
  }
}
