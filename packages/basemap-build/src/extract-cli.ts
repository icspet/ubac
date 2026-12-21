import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseArgs } from 'node:util'
import { buildUrl, extractArgs, extractManifest, PROTOMAPS_BUILD, regionPolygon } from './extract'
import { isRegion, REGIONS, type RegionName } from './regions'
import { BASEMAP_LAYERS } from './strip'
import { stripArchive } from './strip-archive'

const USAGE = `Usage: pnpm basemap:extract [--region pyrenees,alps] [--build ${PROTOMAPS_BUILD}]
       pnpm basemap:extract --restrip

Cuts the Protomaps daily build to the boxes of the regions (default: all of them), up to z14,
keeps only the layers the style draws (${BASEMAP_LAYERS.join(', ')}), and writes basemap.pmtiles
and basemap-manifest.json in UBAC_BASEMAP_DIR (default: ~/ubac-data/basemap). --restrip skips
the download and strips the basemap.pmtiles already there. Needs the pmtiles CLI
(https://github.com/protomaps/go-pmtiles) on the PATH, or in PMTILES_BIN. The app never reads
build.protomaps.com; it reads the archive.`

async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

async function download(bin: string, build: string, output: string, regionPath: string) {
  rmSync(output, { force: true })
  const args = extractArgs({ source: buildUrl(build), output, regionPath })
  console.log(`${bin} ${args.join(' ')}`)
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit' })
    child.on('error', (error) => reject(new Error(`Cannot run ${bin}: ${error.message}`)))
    child.on('close', resolve)
  })
  if (code !== 0) throw new Error(`pmtiles extract stopped with exit code ${code}`)
}

function previousPmtiles(dir: string): string | undefined {
  try {
    return JSON.parse(readFileSync(join(dir, 'basemap-manifest.json'), 'utf8')).tools?.pmtiles
  } catch {
    return undefined
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      region: { type: 'string', default: Object.keys(REGIONS).join(',') },
      build: { type: 'string', default: PROTOMAPS_BUILD },
      restrip: { type: 'boolean', default: false },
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

  const final = join(dir, 'basemap.pmtiles')
  // --restrip keeps the archive it read in work/, so a bad strip never loses the extract.
  const building = join(work, values.restrip ? 'unstripped.pmtiles' : 'building.pmtiles')
  let build = values.build
  if (values.restrip) {
    const previous = JSON.parse(readFileSync(join(dir, 'basemap-manifest.json'), 'utf8'))
    build = previous.source.build
    // A run that stopped half way left the extract in work/ and no basemap.pmtiles: read it there.
    if (existsSync(final)) {
      rmSync(building, { force: true })
      renameSync(final, building)
    } else if (!existsSync(building)) {
      throw new Error(`--restrip needs ${final} or ${building}; neither exists`)
    }
  } else {
    await download(bin, values.build, building, regionPath)
  }

  const started = Date.now()
  const stripped = await stripArchive(
    building,
    join(work, 'stripped.pmtiles'),
    regions as RegionName[],
  )
  rmSync(final, { force: true })
  renameSync(join(work, 'stripped.pmtiles'), final)
  if (!values.restrip) rmSync(building, { force: true })
  const seconds = Math.round((Date.now() - started) / 1000)
  console.log(
    `Kept ${BASEMAP_LAYERS.join(', ')}: ${stripped.tilesOut} of ${stripped.tilesIn} tiles, ` +
      `${stripped.bytesIn} to ${stripped.bytesOut} bytes in ${seconds} s`,
  )
  const pmtilesVersion = values.restrip
    ? null
    : /pmtiles\s+(\S+?),/.exec(execFileSync(bin, ['version'], { encoding: 'utf8' }))
  const manifest = extractManifest({
    build,
    regions: regions as RegionName[],
    file: 'basemap.pmtiles',
    bytes: statSync(final).size,
    sha256: await sha256(final),
    builtAt: new Date().toISOString(),
    tools: {
      pmtiles: pmtilesVersion?.[1] ?? previousPmtiles(dir) ?? 'unknown',
      node: process.version,
    },
  })
  writeFileSync(join(dir, 'basemap-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`Wrote ${final}: ${manifest.bytes} bytes, sha256 ${manifest.sha256}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
