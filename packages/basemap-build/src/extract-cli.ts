import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseArgs } from 'node:util'
import {
  buildUrl,
  extractArgs,
  extractManifest,
  PROTOMAPS_BUILD,
  regionPolygon,
} from './extract'
import { isRegion, REGIONS, type RegionName } from './regions'

const USAGE = `Usage: pnpm basemap:extract [--region pyrenees,alps] [--build ${PROTOMAPS_BUILD}]

Cuts the Protomaps daily build to the boxes of the regions (default: all of them), up to z14,
and writes basemap.pmtiles and basemap-manifest.json in UBAC_BASEMAP_DIR (default:
~/ubac-data/basemap). Needs the pmtiles CLI (https://github.com/protomaps/go-pmtiles) on the
PATH, or in PMTILES_BIN. The app never reads build.protomaps.com; it reads the archive.`

async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

async function main() {
  const { values } = parseArgs({
    options: {
      region: { type: 'string', default: Object.keys(REGIONS).join(',') },
      build: { type: 'string', default: PROTOMAPS_BUILD },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log(USAGE)
    return
  }
  const regions = values.region.split(',').map((r) => r.trim())
  const unknown = regions.find((r) => !isRegion(r))
  if (unknown)
    throw new Error(`Unknown region "${unknown}". Regions: ${Object.keys(REGIONS).join(', ')}`)

  const dir = process.env.UBAC_BASEMAP_DIR || join(homedir(), 'ubac-data', 'basemap')
  const bin = process.env.PMTILES_BIN || 'pmtiles'
  const work = join(dir, 'work', 'extract')
  mkdirSync(work, { recursive: true })
  const regionPath = join(work, 'regions.geojson')
  writeFileSync(
    regionPath,
    JSON.stringify({
      type: 'Feature',
      properties: {},
      geometry: regionPolygon(regions as RegionName[]),
    }),
  )

  const building = join(work, 'building.pmtiles')
  rmSync(building, { force: true })
  const args = extractArgs({ source: buildUrl(values.build), output: building, regionPath })
  console.log(`${bin} ${args.join(' ')}`)
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit' })
    child.on('error', (error) => reject(new Error(`Cannot run ${bin}: ${error.message}`)))
    child.on('close', resolve)
  })
  if (code !== 0) throw new Error(`pmtiles extract stopped with exit code ${code}`)

  const final = join(dir, 'basemap.pmtiles')
  rmSync(final, { force: true })
  renameSync(building, final)
  const pmtilesVersion = /pmtiles\s+(\S+?),/.exec(
    execFileSync(bin, ['version'], { encoding: 'utf8' }),
  )
  const manifest = extractManifest({
    build: values.build,
    regions: regions as RegionName[],
    file: 'basemap.pmtiles',
    bytes: statSync(final).size,
    sha256: await sha256(final),
    builtAt: new Date().toISOString(),
    tools: { pmtiles: pmtilesVersion?.[1] ?? 'unknown', node: process.version },
  })
  writeFileSync(join(dir, 'basemap-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`Wrote ${final}: ${manifest.bytes} bytes, sha256 ${manifest.sha256}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
