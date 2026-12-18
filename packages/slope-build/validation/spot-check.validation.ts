import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { expect, test } from 'vitest'
import { readClassPng } from '../src/png'
import { BASE_ZOOM, REGION_ZOOM, tileXOfLon, tileYOfLat } from '../src/regions'

// Known points read back from the built archives in UBAC_SLOPE_DIR (default ~/ubac-data/slope).
// Needs the Pyrenees build. The expectations were written before the first look at the output:
// the summits have steep ground within ~100 m, and a valley floor reads class 0 at its centre and in 95 % of its window (the first draft asked for no steep pixel at all, and the Puigcerda window, which holds a river terrace edge, showed that was too strict).
const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')

class FileSource implements Source {
  private readonly path: string
  constructor(path: string) {
    this.path = path
  }
  getKey() {
    return this.path
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const file = await open(this.path)
    try {
      const buffer = new Uint8Array(length)
      const { bytesRead } = await file.read(buffer, 0, length, offset)
      return { data: buffer.buffer.slice(0, bytesRead) }
    } finally {
      await file.close()
    }
  }
}

const archives = new Map<string, PMTiles>()
function archiveOf(x: number, y: number) {
  const name = `${REGION_ZOOM}-${x >> (BASE_ZOOM - REGION_ZOOM)}-${y >> (BASE_ZOOM - REGION_ZOOM)}`
  let a = archives.get(name)
  if (!a) {
    a = new PMTiles(new FileSource(join(dir, `slope-${name}.pmtiles`)))
    archives.set(name, a)
  }
  return a
}

/** Classes in a square window of `radius` pixels around a point, from the z13 class tiles. */
async function window(lon: number, lat: number, radius: number) {
  const fx = tileXOfLon(lon, BASE_ZOOM)
  const fy = tileYOfLat(lat, BASE_ZOOM)
  const counts = [0, 0, 0, 0, 0]
  let centre = -1
  const tiles = new Map<string, Uint8Array | undefined>()
  const SIZE = 512
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = Math.floor(fx * SIZE) + dx
      const py = Math.floor(fy * SIZE) + dy
      const tx = Math.floor(px / SIZE)
      const ty = Math.floor(py / SIZE)
      const key = `${tx},${ty}`
      if (!tiles.has(key)) {
        const got = await archiveOf(tx, ty).getZxy(BASE_ZOOM, tx, ty)
        tiles.set(key, got ? readClassPng(new Uint8Array(got.data)).indices : undefined)
      }
      const indices = tiles.get(key)
      if (!indices) throw new Error(`No class tile ${BASE_ZOOM}/${tx}/${ty}`)
      const v = indices[(py - ty * SIZE) * SIZE + (px - tx * SIZE)] as number
      counts[v] = (counts[v] ?? 0) + 1
      if (dx === 0 && dy === 0) centre = v
    }
  }
  return { centre, counts, max: counts.findLastIndex((n) => n > 0) }
}

// radius 15 px is about 100 m at z13 and 42 N (7 m per pixel).
const POINTS = [
  { name: 'Aneto summit (3404 m)', lon: 0.6564, lat: 42.6325, radius: 15, steep: true },
  { name: 'Pic du Midi d Ossau', lon: -0.4383, lat: 42.8506, radius: 15, steep: true },
  // South of the old 42.2 N box edge: only built since the boxes snap to the z8 grid.
  { name: 'Montsec, Congost de Mont-rebei', lon: 0.75, lat: 42.05, radius: 40, steep: true },
  { name: 'Cerdanya floor near Puigcerda', lon: 1.9285, lat: 42.4325, radius: 30, steep: false },
  { name: 'Aran valley floor near Vielha', lon: 0.796, lat: 42.702, radius: 10, steep: false },
] as const

test('known points have the expected class in the built archives', async () => {
  const lines: string[] = []
  for (const p of POINTS) {
    const r = await window(p.lon, p.lat, p.radius)
    lines.push(
      `${p.name}: centre class ${r.centre}, highest class in +-${p.radius} px ${r.max}, ` +
        `pixels per class ${r.counts.join('/')}`,
    )
    if (p.steep) expect(r.max, p.name).toBeGreaterThanOrEqual(3)
    else {
      // A valley floor has terrace edges and river banks, so a few steep pixels are fine.
      const total = r.counts.reduce((a, b) => a + b, 0)
      expect(r.centre, p.name).toBe(0)
      expect((r.counts[0] ?? 0) / total, p.name).toBeGreaterThanOrEqual(0.95)
    }
  }
  console.log(lines.join('\n'))
}, 60_000)
