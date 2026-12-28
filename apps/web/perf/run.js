// Runs in the page the preview server serves at /perf (see plugin.ts). It moves the map by itself,
// times every frame, shows the results and posts them to the server. Plain JavaScript, because it
// is served as it is, next to the production build.

const ANETO = [0.6563, 42.6314]
const PYRENEES = [1.0, 42.65]
const params = new URLSearchParams(location.search)
const seconds = Number(params.get('seconds') ?? 6)
const rounds = Number(params.get('rounds') ?? 2)
/** Comma-separated names of the variants to run. Empty: all of them, after the flights. */
const only = params.get('only')?.split(',').filter(Boolean) ?? []

const panel = document.createElement('pre')
panel.style.cssText =
  'position:fixed;inset:auto 0 0 0;z-index:9999;margin:0;padding:12px;max-height:45%;overflow:auto;' +
  'background:#000;color:#fff;font:12px/1.4 monospace;white-space:pre-wrap'
const say = (text) => {
  panel.textContent = `${text}\n${panel.textContent}`
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const round1 = (n) => Math.round(n * 10) / 10

async function waitFor(check, what, limit = 30_000) {
  const end = performance.now() + limit
  while (!check()) {
    if (performance.now() > end) throw new Error(`Timed out waiting for ${what}`)
    await sleep(50)
  }
}

/** Until no tile is pending. Returns false after `limit` ms: a slow network must not stop the run. */
async function settled(map, limit = 30_000) {
  const end = performance.now() + limit
  await nextFrame()
  while (!map.loaded() || map.isMoving()) {
    if (performance.now() > end) return false
    await sleep(50)
  }
  return true
}

function summary(frames) {
  const sorted = [...frames].sort((a, b) => a - b)
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
  const total = frames.reduce((sum, f) => sum + f, 0)
  return {
    frames: frames.length,
    fps: round1((frames.length * 1000) / total),
    median: round1(at(0.5)),
    p95: round1(at(0.95)),
    worst: round1(sorted.at(-1) ?? 0),
    // Share of the time spent in frames longer than two 60 Hz frames: what the eye sees as a jump.
    slowShare: round1((frames.filter((f) => f > 34).reduce((s, f) => s + f, 0) / total) * 100),
  }
}

/** Calls `step` with 0 to 1 on every frame for `ms`, and returns the frame times. */
async function record(ms, step) {
  const frames = []
  const start = await nextFrame()
  let last = start
  for (;;) {
    const now = await nextFrame()
    frames.push(now - last)
    last = now
    if (now - start >= ms) return summary(frames)
    step((now - start) / ms)
  }
}

const orbitAt = (center, zoom, pitch) => ({
  center,
  zoom,
  pitch,
  from: -18,
  degrees: 60,
})

async function orbit(map, view) {
  const { from, degrees, ...camera } = view
  // Visit the path first, so the orbit times drawing and not the network.
  for (const t of [0, 0.33, 0.66, 1, 0]) {
    map.jumpTo({ ...camera, bearing: from + degrees * t })
    await settled(map)
  }
  return record(seconds * 1000, (t) => map.jumpTo({ ...camera, bearing: from + degrees * t }))
}

/** Zooms between two levels and back over loaded ground. */
async function zoomInOut(map) {
  const at = (t) => 11 + 2.5 * (1 - Math.abs(2 * t - 1))
  for (const t of [0, 0.25, 0.5, 0]) {
    map.jumpTo({ center: ANETO, pitch: 55, bearing: 0, zoom: at(t) })
    await settled(map)
  }
  return record(seconds * 1000, (t) =>
    map.jumpTo({ center: ANETO, pitch: 55, bearing: 0, zoom: at(t) }),
  )
}

/** The frames over 50 ms between two moments, longest first, with the scripts that ran in them. */
const longFrames = []
if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'))
  new PerformanceObserver((list) => longFrames.push(...list.getEntries())).observe({
    type: 'long-animation-frame',
  })
const jumps = (from, to) =>
  longFrames
    .filter((f) => f.startTime + f.duration > from && f.startTime < to)
    .sort((a, b) => b.duration - a.duration)
    .slice(0, 5)
    .map((f) => ({
      at: Math.round(f.startTime - from),
      ms: Math.round(f.duration),
      // 0 for a frame that drew nothing.
      drawing: f.renderStart ? Math.round(f.startTime + f.duration - f.renderStart) : 0,
      scripts: f.scripts.map(
        (s) =>
          `${Math.round(s.duration)} ms ${s.invoker} ${s.sourceURL.split('/').pop()}:${s.sourceCharPosition}`,
      ),
    }))

/** A flight over ground that is not loaded: tiles are fetched and decoded on the way. */
async function flight(map, center) {
  map.jumpTo({ center: PYRENEES, zoom: 8, pitch: 0, bearing: 0 })
  await settled(map)
  const start = performance.now()
  map.flyTo({ center, zoom: 13, pitch: 60, bearing: 20, duration: 4000, essential: true })
  const frames = await record(4000, () => {})
  await settled(map)
  const end = performance.now()
  // The browser hands over a long frame a little later.
  await sleep(200)
  return { ...frames, settledAfter: Math.round(end - start), jumps: jumps(start, start + 4000) }
}

const LABELS = /^(basemap|peak|mountain)-/
const show = (map, test, on) => {
  for (const { id } of map.getStyle().layers) {
    if (test.test(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
  }
}
/** A variant without the layers that `test` names. After it, only those that were seen come back. */
function without(map, test) {
  let seen = []
  return [
    () => {
      seen = map
        .getStyle()
        .layers.filter((l) => test.test(l.id) && l.layout?.visibility !== 'none')
        .map(({ id }) => id)
      for (const id of seen) map.setLayoutProperty(id, 'visibility', 'none')
    },
    () => {
      for (const id of seen) map.setLayoutProperty(id, 'visibility', 'visible')
    },
  ]
}
const setBlur = (on) => {
  document.getElementById('perf-no-blur')?.remove()
  if (on) return
  const style = document.createElement('style')
  style.id = 'perf-no-blur'
  style.textContent = '*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}'
  document.head.append(style)
}

/** What the map draws without one of its parts. The difference with `all` is what the part costs. */
function variants(map) {
  const terrain = map.getTerrain()
  const ratio = map.getPixelRatio()
  return {
    all: [() => {}, () => {}],
    'no slope': without(map, /^slope$/),
    'no labels': without(map, LABELS),
    'no glaciers': without(map, /glacier/),
    'no pistes': without(map, /piste/),
    'no contours': without(map, /contour/),
    'no hillshade': without(map, /^hillshade/),
    'no 3D': [() => map.setTerrain(null), () => map.setTerrain(terrain)],
    'no panel blur': [() => setBlur(false), () => setBlur(true)],
    'pixel ratio 1': [() => map.setPixelRatio(1), () => map.setPixelRatio(ratio)],
  }
}

function network() {
  const total = { requests: 0, bytes: 0, hidden: 0 }
  for (const entry of performance.getEntriesByType('resource')) {
    total.requests++
    total.bytes += entry.encodedBodySize
    // Servers that send no Timing-Allow-Origin report 0 bytes.
    if (entry.encodedBodySize === 0) total.hidden++
  }
  return total
}

function gpuName(map) {
  const gl = map.getCanvas().getContext('webgl2')
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
}

async function run() {
  document.body.append(panel)
  say('Measuring. Keep this page in front and do not touch the screen.')
  await waitFor(() => window.__ubacMap && document.querySelector('[data-map-ready]'), 'the map')
  const map = window.__ubacMap
  const firstSettled = await settled(map, 60_000)
  const result = {
    device: params.get('device') ?? 'unnamed',
    date: new Date().toISOString(),
    userAgent: navigator.userAgent,
    gpu: gpuName(map),
    screen: { width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio },
    load: {
      styleReady: Math.round(performance.getEntriesByName('ubac:style-ready')[0]?.startTime ?? 0),
      firstView: firstSettled ? Math.round(performance.now()) : null,
      ...network(),
    },
    view: params.get('view') ?? 'relief with slope',
    layers: map
      .getStyle()
      .layers.filter((l) => l.layout?.visibility !== 'none')
      .map(({ id }) => id),
    orbit: {},
    motion: {},
  }
  say(`Load: ${JSON.stringify(result.load)}`)
  // The slope over the relief, unless a view was asked for: then what that view draws.
  if (!params.get('view')) show(map, /^slope$/, true)

  if (only.length === 0) {
    // Flights first: they need ground that is not loaded yet.
    result.motion.flight = await flight(map, ANETO)
    say(`Flight to Aneto: ${JSON.stringify(result.motion.flight)}`)
    result.motion['flight again'] = await flight(map, ANETO)
    say(`Same flight, tiles cached: ${JSON.stringify(result.motion['flight again'])}`)
    result.motion.zoom = await zoomInOut(map)
    say(`Zoom in and out: ${JSON.stringify(result.motion.zoom)}`)
    result.motion['wide orbit'] = await orbit(map, orbitAt(PYRENEES, 11.6, 62))
    say(`Wide orbit: ${JSON.stringify(result.motion['wide orbit'])}`)
  }

  // Rounds alternate the variants, so a phone that gets hot does not punish only the last ones.
  const close = orbitAt(ANETO, Number(params.get('zoom') ?? 13.2), 60)
  await orbit(map, close)
  for (let i = 1; i <= rounds; i++) {
    for (const [name, [on, off]] of Object.entries(variants(map))) {
      if (only.length > 0 && !only.includes(name)) continue
      on()
      const frames = await orbit(map, close)
      off()
      result.orbit[name] ??= []
      result.orbit[name].push(frames)
      say(`Close orbit ${i}/${rounds}, ${name}: ${JSON.stringify(frames)}`)
    }
  }
  result.total = network()

  const response = await fetch('/perf-results', { method: 'POST', body: JSON.stringify(result) })
  if (!response.ok) throw new Error(`The server did not save the results (${response.status})`)
  say('DONE. The results are saved on the computer.')
  window.__ubacPerf = result
}

run().catch((error) => {
  say(`FAILED: ${error.message}`)
  window.__ubacPerf = { error: error.message }
})
