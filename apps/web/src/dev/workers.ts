export interface WorkerCount {
  name: string
  alive: number
  /** Workers started since the page opened: more than `alive` after one stops or fails. */
  started: number
}

/**
 * Counts the workers that a page starts, by name, from now on. It replaces `scope.Worker` with a
 * class that does the same and keeps count.
 */
export function watchWorkers(scope: { Worker: typeof Worker }): () => WorkerCount[] {
  const counts = new Map<string, WorkerCount>()
  scope.Worker = class extends scope.Worker {
    readonly #count: WorkerCount
    #stopped = false

    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      // The map library gives its own no name. Ours all have one.
      const name = options?.name || 'maplibre'
      this.#count = counts.get(name) ?? { name, alive: 0, started: 0 }
      counts.set(name, this.#count)
      this.#count.alive++
      this.#count.started++
    }

    override terminate() {
      if (!this.#stopped) this.#count.alive--
      this.#stopped = true
      super.terminate()
    }
  }
  return () => [...counts.values()].sort((a, b) => a.name.localeCompare(b.name))
}
