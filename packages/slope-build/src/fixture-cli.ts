import { mkdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { PMTiles } from 'pmtiles'
import { writeFileAtomic } from './atomic'
import {
  buildFixture,
  FIXTURE_ARCHIVE,
  FIXTURE_DIR,
  FIXTURE_FILE,
  FIXTURE_FLAT,
  FIXTURE_STEEP,
  fileSource,
  fixtureTiles,
} from './fixture'
import { readManifest } from './manifest'
import { PYRAMID_ZOOM } from './regions'

const USAGE = `Usage: pnpm slope:fixture

Copies the fixture tiles out of ${FIXTURE_FILE} in UBAC_SLOPE_DIR (default: ~/ubac-data/slope,
built by pnpm slope:build --region pyrenees) into apps/web/e2e/fixtures/slope/${FIXTURE_FILE}.
Reads no network.`

async function main() {
  const { values } = parseArgs({ options: { help: { type: 'boolean', default: false } } })
  if (values.help) {
    console.log(USAGE)
    return
  }
  const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')
  const input = join(dir, FIXTURE_FILE)
  const entry = readManifest(dir).regions[FIXTURE_ARCHIVE]
  if (!entry) throw new Error(`${FIXTURE_ARCHIVE} is not in the manifest of ${dir}: build it first`)
  const size = statSync(input).size
  if (size !== entry.bytes)
    throw new Error(
      `${input} is ${size} bytes but the manifest says ${entry.bytes}: the manifest is not for this file`,
    )
  const source = entry.sources.find((s) => s.name === FIXTURE_ARCHIVE)

  const file = fileSource(input)
  try {
    const bytes = await buildFixture(new PMTiles(file), {
      version: {
        file: entry.file,
        builtAt: entry.builtAt,
        sourceEtag: source?.etag ?? null,
        sourceLastModified: source?.lastModified ?? null,
      },
    })
    const outDir = fileURLToPath(FIXTURE_DIR)
    mkdirSync(outDir, { recursive: true })
    const out = join(outDir, FIXTURE_FILE)
    writeFileAtomic(out, bytes)
    const tiles = fixtureTiles(FIXTURE_STEEP, FIXTURE_FLAT, PYRAMID_ZOOM)
    console.log(`Wrote ${out}: ${bytes.length} bytes, ${tiles.length} tiles`)
    console.log(`Source: ${entry.file} built ${entry.builtAt}, code ${entry.codeHash}`)
    console.log(`Mapterhorn ${FIXTURE_ARCHIVE}: ETag ${source?.etag}, ${source?.lastModified}`)
  } finally {
    file.close()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
