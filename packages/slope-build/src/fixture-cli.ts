import { mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { PMTiles } from 'pmtiles'
import { writeFileAtomic } from './atomic'
import {
  buildFixture,
  FIXTURE_DIR,
  FIXTURE_FILE,
  FIXTURE_FLAT,
  FIXTURE_STEEP,
  fileSource,
  fixtureTiles,
  readFixtureInput,
  writeReadmeVersion,
} from './fixture'
import { currentCodeHash } from './manifest'
import { PYRAMID_ZOOM } from './regions'

const USAGE = `Usage: pnpm slope:fixture [--allow-stale]

Copies the fixture tiles out of ${FIXTURE_FILE} in UBAC_SLOPE_DIR (default: ~/ubac-data/slope,
built by pnpm slope:build --region pyrenees) into apps/web/e2e/fixtures/slope/${FIXTURE_FILE},
and rewrites the source version in the README there. Reads no network. Fails when the archive
was built with other code than the current one, unless --allow-stale.`

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean', default: false },
      'allow-stale': { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log(USAGE)
    return
  }
  const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')
  const { path, version } = readFixtureInput(dir, {
    codeHash: currentCodeHash(),
    allowStale: values['allow-stale'],
  })

  const file = fileSource(path)
  try {
    const bytes = await buildFixture(new PMTiles(file), { version })
    const outDir = fileURLToPath(FIXTURE_DIR)
    mkdirSync(outDir, { recursive: true })
    const out = join(outDir, FIXTURE_FILE)
    writeFileAtomic(out, bytes)
    const tiles = fixtureTiles(FIXTURE_STEEP, FIXTURE_FLAT, PYRAMID_ZOOM).length
    const readme = join(outDir, 'README.md')
    writeFileAtomic(
      readme,
      writeReadmeVersion(readFileSync(readme, 'utf8'), version, bytes.length, tiles),
    )
    console.log(`Wrote ${out}: ${bytes.length} bytes, ${tiles} tiles`)
    console.log(`Source: ${version.file} built ${version.builtAt}, code ${version.codeHash}`)
    console.log(`Mapterhorn: ETag ${version.sourceEtag}, ${version.sourceLastModified}`)
  } finally {
    file.close()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
