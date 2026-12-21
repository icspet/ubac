import { closeSync, openSync, readSync, writeFileSync } from 'node:fs'
import { PMTiles, type Source } from 'pmtiles'
import { gzipTile, type PmtilesTile, writePmtiles } from '../../slope-build/src/pmtiles-writer'
import { EXTRACT_MAXZOOM } from './extract'
import { tileOf } from './fixture'
import { REGIONS, type RegionName } from './regions'
import { BASEMAP_LAYERS, keepLayers } from './strip'

/** Reads a local archive with plain file reads, as the `pmtiles` reader asks for byte ranges. */
class FileSource implements Source {
  private readonly fd: number
  private readonly path: string
  constructor(path: string) {
    this.path = path
    this.fd = openSync(path, 'r')
  }
  getKey() {
    return this.path
  }
  async getBytes(offset: number, length: number) {
    const buffer = Buffer.alloc(length)
    const read = readSync(this.fd, buffer, 0, length, offset)
    return { data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + read) }
  }
  close() {
    closeSync(this.fd)
  }
}

export interface StripResult {
  tilesIn: number
  tilesOut: number
  bytesIn: number
  bytesOut: number
}

/**
 * Copies the basemap archive at `input` to `output` with only `BASEMAP_LAYERS` in each tile.
 * Reads every tile of the region boxes from z0 to the extract's maximum zoom, which is what
 * `pmtiles extract` wrote. A tile left with no layer is not written.
 */
export async function stripArchive(
  input: string,
  output: string,
  regions: readonly RegionName[],
): Promise<StripResult> {
  const source = new FileSource(input)
  const archive = new PMTiles(source)
  const header = await archive.getHeader()
  const metadata = (await archive.getMetadata()) as Record<string, unknown>
  const keep = new Set<string>(BASEMAP_LAYERS)
  const tiles: PmtilesTile[] = []
  const seen = new Set<string>()
  let tilesIn = 0
  let bytesIn = 0
  try {
    for (let z = header.minZoom; z <= Math.min(header.maxZoom, EXTRACT_MAXZOOM); z++) {
      for (const region of regions) {
        const { west, south, east, north } = REGIONS[region].bbox
        const from = tileOf(north, west, z)
        const to = tileOf(south, east, z)
        for (let x = from.x; x <= to.x; x++) {
          for (let y = from.y; y <= to.y; y++) {
            const id = `${z}/${x}/${y}`
            if (seen.has(id)) continue
            seen.add(id)
            // The reader gives the tile already decompressed.
            const tile = await archive.getZxy(z, x, y)
            if (!tile) continue
            tilesIn++
            bytesIn += tile.data.byteLength
            const kept = keepLayers(new Uint8Array(tile.data), keep)
            if (kept.length > 0) tiles.push({ z, x, y, data: gzipTile(kept) })
          }
        }
      }
    }
  } finally {
    source.close()
  }
  const vectorLayers = Array.isArray(metadata.vector_layers)
    ? metadata.vector_layers.filter((l: { id?: string }) => keep.has(l.id ?? ''))
    : undefined
  const bytes = writePmtiles(tiles, {
    tileType: 'mvt',
    tileCompression: 'gzip',
    metadata: { ...metadata, ...(vectorLayers ? { vector_layers: vectorLayers } : {}) },
    bounds: {
      west: header.minLon,
      south: header.minLat,
      east: header.maxLon,
      north: header.maxLat,
    },
  })
  writeFileSync(output, bytes)
  return { tilesIn, tilesOut: tiles.length, bytesIn, bytesOut: bytes.length }
}
