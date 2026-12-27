import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createHttp } from './http'
import { REGIONS } from './regions'
import { runBuild } from './run'

const USAGE = `Usage: pnpm slope:build --region pyrenees|alps [--archive 6-X-Y] [--force]
         [--concurrency 6]

Builds slope-6-X-Y.pmtiles for each z6 archive of the region, in UBAC_SLOPE_DIR
(default: ~/ubac-data/slope). A region that is up to date is skipped unless --force.`

async function main() {
  const { values } = parseArgs({
    options: {
      region: { type: 'string' },
      archive: { type: 'string' },
      force: { type: 'boolean', default: false },
      concurrency: { type: 'string', default: '6' },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help || !values.region || !(values.region in REGIONS)) {
    console.error(USAGE)
    process.exit(values.help ? 0 : 2)
  }
  const concurrency = Number(values.concurrency)
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
    throw new Error('--concurrency is a whole number from 1 to 16')
  }
  const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')
  console.log(`Data folder: ${dir}`)
  const http = createHttp({ concurrency })
  const report = await runBuild({
    dir,
    region: values.region,
    force: values.force,
    http,
    ...(values.archive ? { only: values.archive } : {}),
    log: (line) => console.log(line),
  })
  console.log(
    `Done: ${report.built.length} built, ${report.skipped.length} skipped. ` +
      `${http.stats.requests} requests, ${(http.stats.bytes / 1e6).toFixed(1)} MB, ` +
      `${http.stats.retries} retries.`,
  )
  // Last, so that the lines of the build do not hide them.
  for (const warning of report.warnings) console.warn(warning)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
