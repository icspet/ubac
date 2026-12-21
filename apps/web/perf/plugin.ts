import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const RUN_JS = fileURLToPath(new URL('./run.js', import.meta.url))
const MAX_BODY = 1_000_000

/** A file name from the device name the page sends. It comes from the URL, so nothing is trusted. */
export function resultFileName(device: unknown, date: Date): string {
  const slug = String(device ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `${date.toISOString().replace(/[:.]/g, '-')}-${slug || 'unnamed'}.json`
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY) throw new Error('Body too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Serves the production build at `/perf` with the measuring script added, and saves what it posts
 * in `~/ubac-data/perf`. Only in `vite preview` with `UBAC_PERF=1`: never part of the build.
 */
export function perfPage(): Plugin {
  const outDir = join(homedir(), 'ubac-data', 'perf')
  let dist = ''
  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?', 1)[0]
    if (path === '/perf' && req.method === 'GET') {
      const html = await readFile(join(dist, 'index.html'), 'utf8')
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(html.replace('</body>', '<script type="module" src="/perf-run.js"></script></body>'))
    } else if (path === '/perf-run.js' && req.method === 'GET') {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(await readFile(RUN_JS))
    } else if (path === '/perf-results' && req.method === 'POST') {
      const result = JSON.parse(await readBody(req)) as { device?: unknown }
      await mkdir(outDir, { recursive: true })
      const file = join(outDir, resultFileName(result.device, new Date()))
      await writeFile(file, `${JSON.stringify(result, null, 2)}\n`)
      console.info(`Results saved in ${file}`)
      res.end('saved')
    } else next()
  }
  return {
    name: 'ubac-perf-page',
    configResolved(config) {
      dist = join(config.root, config.build.outDir)
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        handler(req, res, next).catch((error: unknown) => {
          console.error(error)
          res.statusCode = 400
          res.end('failed')
        })
      })
    },
  }
}
