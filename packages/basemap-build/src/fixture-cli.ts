import { closeSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { PMTiles, type Source } from 'pmtiles'
import { gzipTile, writePmtiles } from '../../slope-build/src/pmtiles-writer'
import {
  checkFixtureSize,
  FIXTURE_FILES,
  FIXTURE_MAX_BYTES,
  PEAKS,
  type PeakName,
  selectTiles,
  type TileId,
  wantedTiles,
} from './fixture'

const USAGE = `Usage: pnpm basemap:fixture

Cuts the committed fixtures out of the real archives in UBAC_BASEMAP_DIR (default:
~/ubac-data/basemap): basemap.pmtiles from basemap.pmtiles, and ubac-muntanya-pyrenees.pmtiles from
ubac-muntanya-pyrenees.pmtiles and ubac-muntanya-alps.pmtiles. Writes both and a README into
apps/web/e2e/fixtures/basemap/. Reads no network. Each file stays under ${FIXTURE_MAX_BYTES} bytes.`

const OUT = new URL('../../../apps/web/e2e/fixtures/basemap/', import.meta.url)

function fileSource(path: string): Source & { close: () => void } {
  const fd = openSync(path, 'r')
  return {
    getKey: () => path,
    getBytes: async (offset, length) => {
      const buffer = Buffer.alloc(length)
      const read = readSync(fd, buffer, 0, length, offset)
      return { data: buffer.buffer.slice(0, read) }
    },
    close: () => closeSync(fd),
  }
}

interface Opened {
  name: string
  file: ReturnType<typeof fileSource>
  archive: PMTiles
}

const open = (dir: string, name: string): Opened => {
  const file = fileSource(join(dir, name))
  return { name, file, archive: new PMTiles(file) }
}

/** Reads the wanted tiles from the first source that has them, gzipped as the real ones are. */
async function readTiles(sources: Opened[], wanted: TileId[]) {
  const tiles = new Map<string, TileId & { data: Uint8Array }>()
  for (const t of wanted) {
    for (const source of sources) {
      const got = await source.archive.getZxy(t.z, t.x, t.y)
      if (!got) continue
      // getZxy hands back the tile unzipped; the archive stores it gzipped, like Planetiler's.
      tiles.set(`${t.z}/${t.x}/${t.y}`, { ...t, data: gzipTile(new Uint8Array(got.data)) })
      break
    }
  }
  return tiles
}

/** The most tiles that fit in `maxBytes` once written, found by tightening the tile budget. */
function fit(
  wanted: TileId[],
  tiles: Map<string, TileId & { data: Uint8Array }>,
  write: (chosen: Array<TileId & { data: Uint8Array }>) => Uint8Array,
): { bytes: Uint8Array; count: number } {
  const key = (t: TileId) => `${t.z}/${t.x}/${t.y}`
  const sizeOf = (t: TileId) => tiles.get(key(t))?.data.length ?? 0
  let budget = FIXTURE_MAX_BYTES
  for (;;) {
    const chosen = selectTiles(wanted, sizeOf, budget)
      .map((t) => tiles.get(key(t)))
      .filter((t) => t !== undefined)
    const bytes = write(chosen)
    if (bytes.length <= FIXTURE_MAX_BYTES) return { bytes, count: chosen.length }
    budget -= bytes.length - FIXTURE_MAX_BYTES + 1_000
    if (budget <= 0) throw new Error('No tile fits in the size limit')
  }
}

async function main() {
  const { values } = parseArgs({ options: { help: { type: 'boolean', default: false } } })
  if (values.help) {
    console.log(USAGE)
    return
  }
  const dir = process.env.UBAC_BASEMAP_DIR || join(homedir(), 'ubac-data', 'basemap')
  const outDir = fileURLToPath(OUT)
  mkdirSync(outDir, { recursive: true })
  const manifest = JSON.parse(readFileSync(join(dir, 'basemap-manifest.json'), 'utf8')) as {
    source: { build: string; buildDate: string }
    sha256: string
    tools: { pmtiles: string }
  }
  const peaks = Object.keys(PEAKS) as PeakName[]
  const sources = {
    basemap: [open(dir, 'basemap.pmtiles')],
    muntanya: [
      open(dir, 'ubac-muntanya-pyrenees.pmtiles'),
      open(dir, 'ubac-muntanya-alps.pmtiles'),
    ],
  }
  const results: Record<string, { bytes: number; tiles: number; source: string }> = {}
  try {
    for (const kind of ['basemap', 'muntanya'] as const) {
      const from = sources[kind]
      const wanted = wantedTiles(peaks, {
        parents: kind === 'basemap' ? 'last' : 'first',
        resort: kind === 'muntanya',
      })
      const tiles = await readTiles(from, wanted)
      const metadata = (await from[0]?.archive.getMetadata()) as Record<string, unknown>
      const header = await from[0]?.archive.getHeader()
      if (!header) throw new Error(`No header in ${from[0]?.name}`)
      const source =
        kind === 'basemap'
          ? `Protomaps daily build ${manifest.source.build} (${manifest.source.buildDate}), extract of ${FIXTURE_FILES.basemap}, sha256 ${manifest.sha256}`
          : `Planetiler ${String(metadata['planetiler:version'])}, OSM data of ${String(metadata['planetiler:osm_europe:osmosisreplicationtime'])}`
      const { bytes, count } = fit(wanted, tiles, (chosen) =>
        writePmtiles(chosen, {
          tileType: 'mvt',
          tileCompression: 'gzip',
          metadata: {
            ...metadata,
            fixture: { source, command: 'pnpm basemap:fixture', tiles: chosen.length },
          },
        }),
      )
      const name = FIXTURE_FILES[kind]
      checkFixtureSize(bytes, name)
      writeFileSync(join(outDir, name), bytes)
      results[name] = { bytes: bytes.length, tiles: count, source }
      console.log(`Wrote ${name}: ${bytes.length} bytes, ${count} tiles`)
      const perZoom = new Map<number, { tiles: number; bytes: number }>()
      for (const t of tiles.values()) {
        const row = perZoom.get(t.z) ?? { tiles: 0, bytes: 0 }
        perZoom.set(t.z, { tiles: row.tiles + 1, bytes: row.bytes + t.data.length })
      }
      console.log(
        `  in the sources: ${[...perZoom].map(([z, r]) => `z${z} ${r.tiles} tiles ${r.bytes} B`).join(', ')}`,
      )
    }
    // The muntanya source line uses the Alps build too: both ran with the same Planetiler.
    writeFileSync(join(outDir, 'README.md'), readme(results, manifest.tools.pmtiles))
  } finally {
    for (const s of [...sources.basemap, ...sources.muntanya]) s.file.close()
  }
}

function readme(
  results: Record<string, { bytes: number; tiles: number; source: string }>,
  pmtilesVersion: string,
): string {
  const rows = Object.entries(results)
    .map(([name, r]) => `| \`${name}\` | ${r.bytes} | ${r.tiles} | ${r.source} |`)
    .join('\n')
  return `# Label archives for the e2e

Small cuts of the real label archives, so CI and the e2e never read the data folder (spec 002, T007,
FR-009). They are vector tiles (gzip), written by \`pnpm basemap:fixture\`. Each file is under
${FIXTURE_MAX_BYTES} bytes; \`packages/basemap-build/src/fixture-committed.test.ts\` fails above that.

## Attribution

Contains data from OpenStreetMap, ODbL 1.0 (https://www.openstreetmap.org/copyright), © OpenStreetMap
contributors. \`basemap.pmtiles\` is cut from the Protomaps basemap build (https://protomaps.com), whose
tiles are OpenStreetMap data under the same licence. \`ubac-muntanya-pyrenees.pmtiles\` is built by Ubac from
OpenStreetMap with Planetiler.

## What is inside

The tile of each peak at z10 and z12 (Aneto, Pica d'Estats), the tile of Dufourspitze at z10
(SC-004), every parent of those down to z0, and then the tiles around them, nearest first, until the
size limit. The mountain archive also holds the tile of a Cerler chairlift at z13 and z14 and the ring around it, where the passes, lifts and pistes begin. A tile that is not in the real archive is not in the fixture. \`ubac-muntanya-pyrenees.pmtiles\`
takes Aneto and Pica d'Estats from the Pyrenees build and Dufourspitze from the Alps build: the e2e reads this one file as the Pyrenees source; it also holds the Dufourspitze tile, so one file serves all of SC-004. There is no Alps file in the fixtures on purpose: its 404 is the missing-region case (FR-011).

| File | Bytes | Tiles | Source |
| --- | --- | --- | --- |
${rows}

## How to make them again

\`\`\`sh
pnpm basemap:extract                      # basemap.pmtiles, needs the pmtiles CLI ${pmtilesVersion}
pnpm basemap:muntanya --region pyrenees   # needs Java 25 and Planetiler 0.11
pnpm basemap:muntanya --region alps
pnpm basemap:fixture
\`\`\`

\`pnpm basemap:fixture\` reads \`UBAC_BASEMAP_DIR\` (default \`~/ubac-data/basemap\`), makes no network
request, and gives the same bytes from the same sources.

Run it only when the schema or the source changes. Each run that changes the bytes adds about 1 MB to
the git history for good.
`
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
