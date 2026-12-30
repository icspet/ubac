import './diagnostics.css'
import { tileCounts } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { dropOld, frameStats } from './frames'
import { type WorkerCount, watchWorkers } from './workers'

/** The figures are of the last seconds. */
const SPAN_MS = 3000
const REFRESH_MS = 500
/** Main-thread work the browser calls long: over 50 ms. */
const LONG = 'longtask'

type Row = readonly [name: string, value: string]

/** Tiles of each source in use: ready, on their way, failed, and kept out of view. */
function tileRows(map: MapLibreMap): Row[] {
  return Object.entries(map.style?.tileManagers ?? {}).flatMap(([id, tiles]) => {
    const states = tiles._inViewTiles.getAllTiles().map((tile) => tile.state)
    const kept = tiles._outOfViewCache.order.length
    if (states.length + kept === 0) return []
    const failed = states.filter((state) => state === 'errored').length
    const coming = states.filter((state) => state === 'loading' || state === 'reloading').length
    const parts = [`${states.length - failed - coming} ready`]
    if (coming) parts.push(`${coming} coming`)
    if (failed) parts.push(`${failed} failed`)
    if (kept) parts.push(`${kept} kept`)
    return [[id, parts.join(', ')]]
  })
}

function memoryRows(): Row[] {
  return Object.entries(tileCounts()).flatMap(([name, { kept, joined, read }]) => {
    const asked = kept + joined + read
    if (asked === 0) return []
    return [[name, `${Math.round((100 * (kept + joined)) / asked)} % of ${asked}`]]
  })
}

const workerRow = ({ name, alive, started }: WorkerCount): Row => [
  name,
  started > alive ? `${alive} (${started} started)` : String(alive),
]

/** Shows the panel, and refreshes it until the page closes. Call it before the map is made. */
export function startDiagnostics(): void {
  const workers = watchWorkers(window)
  const panel = document.createElement('aside')
  panel.className = 'ubac-diagnostics'
  // Figures that change twice a second would talk over the app in a screen reader.
  panel.ariaHidden = 'true'
  document.body.append(panel)

  const frames: number[] = []
  const draws: number[] = []
  const long: { at: number; ms: number }[] = []
  const tick = (now: number) => {
    frames.push(now)
    dropOld(frames, SPAN_MS)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  // Not in Safari or Firefox: there the row is left out.
  const hasLong = PerformanceObserver.supportedEntryTypes.includes(LONG)
  if (hasLong) {
    new PerformanceObserver((list) => {
      for (const { startTime, duration } of list.getEntries()) {
        long.push({ at: startTime, ms: duration })
      }
    }).observe({ type: LONG })
  }

  let watched: MapLibreMap | undefined
  const refresh = () => {
    const map = window.__ubacMap
    if (map !== watched) {
      watched = map
      map?.on('render', () => draws.push(performance.now()))
    }
    const from = performance.now() - SPAN_MS
    while (draws[0] !== undefined && draws[0] < from) draws.shift()
    while (long[0] && long[0].at < from) long.shift()
    const stats = frameStats(frames)
    const ms = (value: number) => `${value.toFixed(1)} ms`
    const groups: [string, Row[]][] = [
      [
        'Last 3 seconds',
        [
          ['frames', stats ? `${Math.round(stats.fps)} per second` : 'none'],
          ...(stats
            ? ([
                ['usual frame', ms(stats.median)],
                ['1 in 20 over', ms(stats.p95)],
                ['longest', ms(stats.worst)],
              ] as const)
            : []),
          ['map drawn', `${Math.round((1000 * draws.length) / SPAN_MS)} per second`],
          ...(hasLong
            ? ([
                ['long tasks', `${long.length}, ${ms(long.reduce((n, l) => n + l.ms, 0))}`],
              ] as const)
            : []),
        ],
      ],
      ['Workers', workers().map(workerRow)],
      ['Tiles', map ? tileRows(map) : []],
      ['Found in memory', memoryRows()],
    ]
    panel.replaceChildren(
      ...groups.flatMap(([title, rows]) => {
        if (rows.length === 0) return []
        const table = document.createElement('table')
        table.createCaption().textContent = title
        for (const cells of rows) {
          const row = table.insertRow()
          for (const text of cells) row.insertCell().textContent = text
        }
        return [table]
      }),
    )
  }
  refresh()
  setInterval(refresh, REFRESH_MS)
}
