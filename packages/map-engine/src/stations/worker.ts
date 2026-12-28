/**
 * Reading the French file off the main thread (constitution V). This file holds both ends:
 * `serveStations` runs in the worker, `readNivoInWorker` on the page.
 */
import { mapWorker } from '../map-worker'
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from '../worker-jobs'
import { readNivo } from './meteofrance'
import type { Station } from './stations'

interface Files {
  files: ArrayBuffer[]
  now: number
}

type Request = (Files & { id: number }) | Cancel
type Reply = JobReply<Station[]>

/** The server sends the `.gz` as a file, so it is opened here. */
const gunzip = (file: ArrayBuffer) =>
  new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).text()

export function serveStations(port: JobPort<Reply, Request>): void {
  serveJobs<Files, Station[]>(
    port,
    async ({ files, now }) => readNivo(await Promise.all(files.map(gunzip)), now),
    () => [],
  )
}

/** One worker for one reading: it comes twice an hour at most. */
export async function readNivoInWorker(files: ArrayBuffer[], now: number): Promise<Station[]> {
  const run = workerJobs<Files, Station[]>(() => mapWorker('stations'), {
    cannot: 'Cannot read the Météo-France file',
    failed: 'The stations worker failed',
  })
  try {
    return await run({ files, now }, new AbortController().signal, files)
  } finally {
    run.stop('The file has been read')
  }
}
