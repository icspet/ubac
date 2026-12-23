import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { get } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer, preview } from 'vite'
import { basemapData, slopeData } from '../vite-plugin-slope-data'
import { expect, test } from './test'

test.use({ map: 'real' })

// The served folders: playwright.config.ts points UBAC_SLOPE_DIR and UBAC_BASEMAP_DIR here.
const TARGETS = [
  { prefix: '/slope-data/', fixtures: './fixtures/slope', archive: 'slope-6-1-2.pmtiles' },
  { prefix: '/basemap-data/', fixtures: './fixtures/basemap', archive: 'basemap.pmtiles' },
] as const

for (const { prefix, fixtures } of TARGETS) {
  const fixtureDir = fileURLToPath(new URL(fixtures, import.meta.url))
  const fixtureArchive = existsSync(fixtureDir)
    ? readdirSync(fixtureDir).find((name) => name.endsWith('.pmtiles'))
    : undefined

  test.describe(`${prefix} on the preview server`, () => {
    test('answers 404 for a missing archive', async ({ request }) => {
      const response = await request.get(`${prefix}missing-0-0.pmtiles`)
      expect(response.status()).toBe(404)
    })

    test('serves nothing outside the folder or that is not an archive', async ({ request }) => {
      for (const path of [
        `${prefix}..%2fpackage.json`,
        `${prefix}%2e%2e%2fvite.config.ts`,
        `${prefix}..%5cpackage.json`,
        `${prefix}manifest.json`,
      ]) {
        const response = await request.get(path)
        expect(response.status(), path).toBe(404)
      }
    })

    test('answers a range request on the fixture archive with 206', async ({ request }) => {
      test.skip(!fixtureArchive, `no fixture archive in ${fixtures} in this checkout`)
      const response = await request.get(`${prefix}${fixtureArchive}`, {
        headers: { Range: 'bytes=0-6' },
      })
      expect(response.status()).toBe(206)
      // Every PMTiles v3 archive starts with this magic number.
      expect((await response.body()).toString('latin1')).toBe('PMTiles')
    })
  })
}

/** Whether this process still holds `path` open: the dev and preview servers below run in it. */
function heldOpen(path: string, spare: string): boolean {
  if (process.platform === 'linux') {
    return readdirSync('/proc/self/fd').some((fd) => {
      try {
        return readlinkSync(`/proc/self/fd/${fd}`) === path
      } catch {
        return false
      }
    })
  }
  // On Windows a rename over an open file fails, as the final rename of slope-build does.
  try {
    writeFileSync(spare, 'new')
    renameSync(spare, path)
    return false
  } catch {
    return true
  }
}

// A tiny archive generated here, so these checks do not depend on the fixture.
for (const mode of ['dev', 'preview'] as const) {
  test.describe(`archive data on the ${mode} server`, () => {
    test.skip(({ isMobile }) => isMobile, 'server checks, no need to run them per device')

    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251)
    let root: string
    const dirs: Record<string, string> = {}
    let baseUrl: string
    let close: () => Promise<void>

    test.beforeAll(async () => {
      // root/slope and root/basemap are served; root/outside.pmtiles must stay out of reach.
      root = mkdtempSync(join(tmpdir(), 'ubac-data-'))
      for (const { prefix, archive } of TARGETS) {
        const dir = join(root, prefix.replaceAll('/', ''))
        mkdirSync(dir)
        writeFileSync(join(dir, archive), bytes)
        dirs[prefix] = dir
      }
      writeFileSync(join(root, 'outside.pmtiles'), 'outside')
      const config = {
        configFile: false as const,
        root,
        logLevel: 'silent' as const,
        plugins: [
          slopeData({ dir: dirs['/slope-data/'] as string }),
          basemapData({ dir: dirs['/basemap-data/'] as string }),
        ],
      }
      if (mode === 'dev') {
        const server = await createServer({ ...config, server: { port: 0, ws: false } })
        await server.listen()
        baseUrl = `http://localhost:${(server.httpServer?.address() as AddressInfo | undefined)?.port}`
        close = () => server.close()
      } else {
        const server = await preview({ ...config, build: { outDir: '.' }, preview: { port: 0 } })
        baseUrl = `http://localhost:${(server.httpServer.address() as AddressInfo).port}`
        close = () => server.close()
      }
    })

    test.afterAll(async () => {
      await close?.()
      rmSync(root, { recursive: true, force: true })
    })

    for (const { prefix, archive } of TARGETS) {
      test(`${prefix}: answers a range request with 206 and the right bytes`, async ({
        request,
      }) => {
        const response = await request.get(`${baseUrl}${prefix}${archive}`, {
          headers: { Range: 'bytes=10-19' },
        })
        expect(response.status()).toBe(206)
        expect(response.headers()['content-range']).toBe('bytes 10-19/1000')
        expect(response.headers()['content-length']).toBe('10')
        expect(response.headers()['accept-ranges']).toBe('bytes')
        expect(response.headers().etag).toMatch(/^"[^"]+"$/)
        expect(response.headers()['last-modified']).toBeTruthy()
        expect([...(await response.body())]).toEqual([...bytes.subarray(10, 20)])
      })

      test(`${prefix}: clamps a range past the end, as the pmtiles client sends`, async ({
        request,
      }) => {
        const response = await request.get(`${baseUrl}${prefix}${archive}`, {
          headers: { Range: 'bytes=0-16383' },
        })
        expect(response.status()).toBe(206)
        expect(response.headers()['content-range']).toBe('bytes 0-999/1000')
        expect((await response.body()).length).toBe(1000)
      })

      test(`${prefix}: answers 416 for a range that starts past the end`, async ({ request }) => {
        const response = await request.get(`${baseUrl}${prefix}${archive}`, {
          headers: { Range: 'bytes=1000-' },
        })
        expect(response.status()).toBe(416)
        expect(response.headers()['content-range']).toBe('bytes */1000')
      })

      test(`${prefix}: sends the whole archive without a range`, async ({ request }) => {
        const response = await request.get(`${baseUrl}${prefix}${archive}`)
        expect(response.status()).toBe(200)
        expect(response.headers()['accept-ranges']).toBe('bytes')
        expect((await response.body()).length).toBe(1000)
      })

      test(`${prefix}: answers HEAD with the length and no body`, async ({ request }) => {
        const response = await request.head(`${baseUrl}${prefix}${archive}`, {
          headers: { Range: 'bytes=10-19' },
        })
        expect(response.status()).toBe(206)
        expect(response.headers()['content-length']).toBe('10')
        expect((await response.body()).length).toBe(0)
      })

      test(`${prefix}: closes the archive when the client aborts mid-body`, async () => {
        // Large enough that the body is still streaming when the client goes away.
        const archive = join(dirs[prefix] as string, 'big.pmtiles')
        writeFileSync(archive, Buffer.alloc(32 * 1024 * 1024))
        await new Promise<void>((done, fail) => {
          const req = get(`${baseUrl}${prefix}big.pmtiles`, (res) => {
            res.once('data', () => {
              req.destroy()
              done()
            })
          })
          req.on('error', (error) => {
            if (!req.destroyed) fail(error)
          })
        })
        const spare = join(root, 'spare.pmtiles')
        await expect.poll(() => heldOpen(archive, spare), { timeout: 5_000 }).toBe(false)
      })

      test(`${prefix}: answers 404 for a missing archive and for a file outside the folder`, async ({
        request,
      }) => {
        for (const path of [
          `${prefix}missing-0-0.pmtiles`,
          `${prefix}..%2foutside.pmtiles`,
          `${prefix}%2e%2e%2foutside.pmtiles`,
          `${prefix}..%5coutside.pmtiles`,
        ]) {
          const response = await request.get(`${baseUrl}${path}`)
          expect(response.status(), path).toBe(404)
        }
      })
    }
  })
}
