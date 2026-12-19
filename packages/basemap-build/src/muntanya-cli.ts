import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { PBF_ROUTES, PLANETILER_VERSION, planetilerArgs, schemaText } from './muntanya'
import { isRegion, REGIONS } from './regions'

const USAGE = `Usage: pnpm basemap:muntanya --region pyrenees|alps [--layerstats] [--heap 8g]

Builds ubac-muntanya-<region>.pmtiles in UBAC_BASEMAP_DIR (default: ~/ubac-data/basemap) with
Planetiler ${PLANETILER_VERSION} (Java 25 or later on the PATH) and ubac-muntanya.yml, from the Geofabrik
extracts of the region, clipped to its box. Planetiler downloads a missing extract into
<folder>/sources/. The jar is read from PLANETILER_JAR, default <folder>/tools/planetiler.jar.
--layerstats also writes <archive>.layerstats.tsv.gz (features and bytes per tile and layer).`

async function main() {
  const { values } = parseArgs({
    options: {
      region: { type: 'string' },
      layerstats: { type: 'boolean', default: false },
      heap: { type: 'string', default: '8g' },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help || !values.region || !isRegion(values.region)) {
    console.error(USAGE)
    process.exit(values.help ? 0 : 2)
  }
  if (!/^\d+[gm]$/i.test(values.heap)) throw new Error('--heap looks like 8g or 4096m')
  const region = values.region
  const dir = process.env.UBAC_BASEMAP_DIR || join(homedir(), 'ubac-data', 'basemap')
  const jar = process.env.PLANETILER_JAR || join(dir, 'tools', 'planetiler.jar')
  if (!existsSync(jar)) {
    throw new Error(
      `Cannot find Planetiler at ${jar}. Download planetiler.jar ${PLANETILER_VERSION} from ` +
        'https://github.com/onthegomap/planetiler/releases or set PLANETILER_JAR.',
    )
  }

  const work = join(dir, 'work', `muntanya-${region}`)
  mkdirSync(work, { recursive: true })
  const schemaPath = join(work, 'schema.yml')
  const schema = readFileSync(
    fileURLToPath(new URL('../ubac-muntanya.yml', import.meta.url)),
    'utf8',
  )
  writeFileSync(schemaPath, schemaText(PBF_ROUTES[region], 'sources', schema))

  const final = join(dir, `ubac-muntanya-${region}.pmtiles`)
  // Planetiler writes here; the rename at the end means a failed run leaves the old archive.
  const building = join(work, 'building.pmtiles')
  // Paths are relative to the data folder (the child runs there): Planetiler reads "C:/..." as a URL.
  const args = [
    `-Xmx${values.heap}`,
    '-jar',
    jar,
    ...planetilerArgs({
      schemaPath: relative(dir, schemaPath),
      output: relative(dir, building),
      bbox: REGIONS[region].bbox,
      tmpDir: relative(dir, join(work, 'tmp')),
      layerStats: values.layerstats,
    }),
  ]
  console.log(`java ${args.join(' ')}`)
  const started = Date.now()
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn('java', args, { stdio: 'inherit', cwd: dir })
    child.on('error', (error) =>
      reject(new Error(`Cannot run java (Java 25 or later must be on the PATH): ${error.message}`)),
    )
    child.on('close', resolve)
  })
  if (code !== 0) throw new Error(`Planetiler stopped with exit code ${code}`)

  rmSync(final, { force: true })
  renameSync(building, final)
  if (values.layerstats) {
    rmSync(`${final}.layerstats.tsv.gz`, { force: true })
    renameSync(`${building}.layerstats.tsv.gz`, `${final}.layerstats.tsv.gz`)
  }
  const seconds = Math.round((Date.now() - started) / 1000)
  console.log(`Wrote ${final}: ${statSync(final).size} bytes in ${seconds} s`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
