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
import { expect, test } from '@playwright/test'
import { createServer, preview } from 'vite'
import { slopeData } from '../vite-plugin-slope-data'

// The served folder: playwright.config.ts points UBAC_SLOPE_DIR here.
const fixtureDir = fileURLToPath(new URL('./fixtures/slope', import.meta.url))
const fixtureArchive = existsSync(fixtureDir)
  ? readdirSync(fixtureDir).find((name) => name.endsWith('.pmtiles'))
  : undefined

test.describe('slope data on the preview server', () => {
  test('answers 404 for a missing archive', async ({ request }) => {
    const response = await request.get('/slope-data/slope-6-0-0.pmtiles')
    expect(response.status()).toBe(404)
  })

  test('serves nothing outside the folder or that is not an archive', async ({ request }) => {
    for (const path of [
      '/slope-data/..%2fpackage.json',
      '/slope-data/%2e%2e%2fvite.config.ts',
      '/slope-data/..%5cpackage.json',
      '/slope-data/manifest.json',
    ]) {
      const response = await request.get(path)
      expect(response.status(), path).toBe(404)
    }
  })

  test('answers a range request on the fixture archive with 206', async ({ request }) => {
    test.skip(!fixtureArchive, 'the fixture archive (T027) is not in this checkout')
    const response = await request.get(`/slope-data/${fixtureArchive}`, {
      headers: { Range: 'bytes=0-6' },
    })
    expect(response.status()).toBe(206)
    // Every PMTiles v3 archive starts with this magic number.
    expect((await response.body()).toString('latin1')).toBe('PMTiles')
  })
})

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
  test.describe(`slope data on the ${mode} server`, () => {
    test.skip(({ isMobile }) => isMobile, 'server checks, no need to run them per device')

    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251)
    let root: string
    let dir: string
    let baseUrl: string
    let close: () => Promise<void>

    test.beforeAll(async () => {
      // root/slope is served; root/outside.pmtiles must stay out of reach.
      root = mkdtempSync(join(tmpdir(), 'ubac-slope-'))
      dir = join(root, 'slope')
      mkdirSync(dir)
      writeFileSync(join(dir, 'slope-6-1-2.pmtiles'), bytes)
      writeFileSync(join(root, 'outside.pmtiles'), 'outside')
      const config = {
        configFile: false as const,
        root: dir,
        logLevel: 'silent' as const,
        plugins: [slopeData({ dir })],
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

    test('answers a range request with 206 and the right bytes', async ({ request }) => {
      const response = await request.get(`${baseUrl}/slope-data/slope-6-1-2.pmtiles`, {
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

    test('clamps a range past the end, as the pmtiles client sends', async ({ request }) => {
      const response = await request.get(`${baseUrl}/slope-data/slope-6-1-2.pmtiles`, {
        headers: { Range: 'bytes=0-16383' },
      })
      expect(response.status()).toBe(206)
      expect(response.headers()['content-range']).toBe('bytes 0-999/1000')
      expect((await response.body()).length).toBe(1000)
    })

    test('answers 416 for a range that starts past the end', async ({ request }) => {
      const response = await request.get(`${baseUrl}/slope-data/slope-6-1-2.pmtiles`, {
        headers: { Range: 'bytes=1000-' },
      })
      expect(response.status()).toBe(416)
      expect(response.headers()['content-range']).toBe('bytes */1000')
    })

    test('sends the whole archive without a range', async ({ request }) => {
      const response = await request.get(`${baseUrl}/slope-data/slope-6-1-2.pmtiles`)
      expect(response.status()).toBe(200)
      expect(response.headers()['accept-ranges']).toBe('bytes')
      expect((await response.body()).length).toBe(1000)
    })

    test('answers HEAD with the length and no body', async ({ request }) => {
      const response = await request.head(`${baseUrl}/slope-data/slope-6-1-2.pmtiles`, {
        headers: { Range: 'bytes=10-19' },
      })
      expect(response.status()).toBe(206)
      expect(response.headers()['content-length']).toBe('10')
      expect((await response.body()).length).toBe(0)
    })

    test('closes the archive when the client aborts mid-body', async () => {
      // Large enough that the body is still streaming when the client goes away.
      const archive = join(dir, 'slope-6-9-9.pmtiles')
      writeFileSync(archive, Buffer.alloc(32 * 1024 * 1024))
      await new Promise<void>((done, fail) => {
        const req = get(`${baseUrl}/slope-data/slope-6-9-9.pmtiles`, (res) => {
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

    test('answers 404 for a missing archive and for a file outside the folder', async ({
      request,
    }) => {
      for (const path of [
        '/slope-data/slope-6-0-0.pmtiles',
        '/slope-data/..%2foutside.pmtiles',
        '/slope-data/%2e%2e%2foutside.pmtiles',
        '/slope-data/..%5coutside.pmtiles',
      ]) {
        const response = await request.get(`${baseUrl}${path}`)
        expect(response.status(), path).toBe(404)
      }
    })
  })
}
