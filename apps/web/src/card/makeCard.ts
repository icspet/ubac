import { grafit } from '@ubac/design-tokens'
import {
  bulletinDay,
  HILLSHADE_SOURCE,
  openRegions,
  PEAK_LAYERS,
  REGIONS_URL,
  regionsAlong,
} from '@ubac/map-engine'
import {
  BADGE_GAP,
  besideLine,
  CARD,
  type CardBulletin,
  type CardText,
  cardPanel,
  drawMarks,
  groupMarks,
  keyPointsOf,
  LEADER,
  type Mark,
  servicesAlong,
} from '@ubac/map-engine/card'
import { sampleLines } from '@ubac/map-engine/profile'
import { cameraForTrack, showTrack, steepMarks, type TrackLines } from '@ubac/map-engine/track'
import type { Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl'
import { keepPeakNames } from '../poster/names'
import type { Picture } from '../poster/PictureMaker'
import { BULLETINS_NOTE, RECORDED_NOTE } from '../ui/filterNote'
import { privateFetch } from '../ui/privateFetch'
import { creditOf, missingNote, next, openMap, readView } from '../video/off-map'
import type { VideoLine } from '../video/record'

/** What is not there by then is said to be missing. */
const LIMIT_MS = (import.meta.env.VITE_TEST_HOOKS && window.__ubacVideo?.limitMs) || 30_000
/** For each read of the warning regions. */
const REGIONS_TIMEOUT_MS = 15_000
/** Metres between the points whose warning region is asked, and the most of them. */
const REGION_STEP = 100
const REGION_POINTS = 2000
const PIXEL_RATIO = 2
/** Room round the line on the map, for its badges, and size of the peak names, in screen points. */
const AIR = 46
const NAME_SIZE = 18
/** How much wider than on screen the line is drawn: it is read small, in sunlight. */
const WIDER = 2

type SymbolLayout = NonNullable<SymbolLayerSpecification['layout']>
/** Where a peak name may sit round its summit. */
const ANCHORS: NonNullable<SymbolLayout['text-variable-anchor']> = [
  'top',
  'left',
  'right',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]

const ORIGINS = {
  file: 'From a GPX file.',
  drawn: 'Drawn in Ubac.',
  shared: 'From a shared link.',
}

interface Options {
  /** An element of the page, out of sight, for the map to live in. */
  stage: HTMLElement
  signal: AbortSignal
}

/** The bulletins of the places of the line. That they could not be asked is said, never hidden. */
async function bulletinsOf(lines: TrackLines, signal: AbortSignal): Promise<CardBulletin> {
  const { samples } = sampleLines(lines, REGION_STEP, REGION_POINTS)
  try {
    const archive = openRegions(REGIONS_URL, (url, asked, init) =>
      privateFetch(url, AbortSignal.any([asked, signal]), REGIONS_TIMEOUT_MS, init),
    )
    const points = samples.map(({ lng, lat }): [number, number] => [lng, lat])
    const regions = await regionsAlong(archive, points, bulletinDay(new Date()), signal)
    return { ...servicesAlong(regions), failed: false }
  } catch {
    // Not logged: the address of a tile says where the line is.
    signal.throwIfAborted()
    return { services: [], uncovered: false, failed: true }
  }
}

/** The badges of the key points, in screen points of the map. */
function badgesOf(map: MapLibreMap, { profile }: VideoLine): Mark[] {
  const onMap = (lng: number, lat: number) => map.project([lng, lat])
  const course = profile.columns.map(({ lng, lat }) => onMap(lng, lat))
  const marks = keyPointsOf(profile).map(({ letter, lng, lat }) => {
    const { x, y } = onMap(lng, lat)
    return { letter, x, y }
  })
  // The sizes of a badge are pixels of the card.
  return groupMarks(marks, BADGE_GAP / PIXEL_RATIO).map((mark) =>
    besideLine(mark, course, LEADER / PIXEL_RATIO),
  )
}

/** The line as the map draws it, wider, with the letters of the card in place of its two ends. */
async function drawTrack(
  map: MapLibreMap,
  line: VideoLine,
  badges: readonly Mark[],
  signal: AbortSignal,
) {
  const marks = steepMarks(line.drawn, line.measured, line.profile.columns)
  await showTrack(map, line.drawn, signal, { dashes: line.dashes, marks })
  for (const id of map.getLayersOrder()) {
    if (!id.startsWith('ubac-track-')) continue
    if (map.getLayer(id)?.type === 'line') {
      const width = map.getPaintProperty(id, 'line-width') as number
      map.setPaintProperty(id, 'line-width', width * WIDER)
    } else map.setLayoutProperty(id, 'visibility', 'none')
  }
  // The edges of the map and the badges hold names off as the line does: a name cut in half
  // reads as another.
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const off = (...corners: [number, number][]) =>
    corners.map((corner) => map.unproject(corner).toArray())
  const edges = off([0, 0], [w, 0], [w, h], [0, h], [0, 0])
  const taken = badges.map(({ x, y }) => off([x - 8, y], [x + 8, y]))
  const blocked = [...line.drawn, edges, ...taken]
  keepPeakNames(map, blocked, line.profile.summary.highest, NAME_SIZE)
  // The summits at the ends of the line have it and its badges beside them: more sides to try.
  for (const id of Object.values(PEAK_LAYERS)) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'text-variable-anchor', ANCHORS)
  }
}

/** A label on a dark box in a corner of the map. */
function label(g: CanvasRenderingContext2D, words: string, top: number, font: string) {
  g.font = `700 30px ${font}`
  const wide = g.measureText(words).width + 32
  g.textAlign = 'left'
  g.fillStyle = grafit[950]
  g.fillRect(16, top, wide, 52)
  g.fillStyle = grafit[50]
  g.fillText(words, 32, top + 37)
}

/**
 * Makes the PNG on this device. Rejects when it cannot, or when `signal` aborts.
 */
export async function makeCard(
  line: VideoLine,
  name: string,
  { stage, signal: asked }: Options,
): Promise<Picture> {
  const canvas = document.createElement('canvas')
  canvas.width = CARD.width
  canvas.height = CARD.height
  try {
    const g = canvas.getContext('2d', { alpha: false })
    if (!g) throw new Error('Cannot draw a canvas of the card')
    const root = getComputedStyle(document.documentElement)
    const font = root.getPropertyValue('--ubac-font-sans')
    const mono = root.getPropertyValue('--ubac-font-mono')
    await Promise.all(
      [`400 40px ${font}`, `700 40px ${font}`, `500 40px ${mono}`].map((face) =>
        document.fonts.load(face),
      ),
    )
    const bulletin = await bulletinsOf(line.measured, asked)
    const [first = '', ...rest] = line.notes.filter((note) => note !== BULLETINS_NOTE)
    const date = new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    const text: CardText = {
      name,
      date: `Made on ${date}`,
      origin: ORIGINS[line.origin],
      notes: [first, ...(line.origin === 'file' ? [RECORDED_NOTE] : []), ...rest],
      bulletin,
      credit: creditOf(new Set()),
      font,
      mono,
    }
    const panel = cardPanel(g, line.profile, text, line.failed)

    const size = { width: CARD.width / PIXEL_RATIO, height: panel.map.height / PIXEL_RATIO }
    // Straight above and north up, on a flat map: no elevations to tilt the frame with.
    const flat = line.measured.map((segment) =>
      segment.map(([lng, lat]): [number, number] => [lng, lat]),
    )
    const { duration: _, ...camera } = cameraForTrack(
      flat,
      size,
      { top: AIR, right: AIR, bottom: AIR, left: AIR },
      { bearing: 0, pitch: 0 },
      true,
    )
    const lost = new AbortController()
    const signal = AbortSignal.any([asked, lost.signal])
    stage.style.width = `${size.width}px`
    stage.style.height = `${size.height}px`
    const { map, close } = await openMap(stage, camera, PIXEL_RATIO, signal, 'relief')
    try {
      map.on('webglcontextlost', () => lost.abort(new Error('The map was lost')))
      const badges = badgesOf(map, line)
      await drawTrack(map, line, badges, signal)
      const view = await readView(map, signal, LIMIT_MS, HILLSHADE_SOURCE)
      const lacks = missingNote(new Set(view.missing))
      await next(map, 'render', signal)
      // In the same task as the render: after it the browser may clear the map's canvas.
      g.drawImage(map.getCanvas(), 0, panel.map.top, CARD.width, panel.map.height)
      panel.draw()
      const onCard = ({ x, y }: { x: number; y: number }) => ({
        x: x * PIXEL_RATIO,
        y: panel.map.top + y * PIXEL_RATIO,
      })
      drawMarks(
        g,
        badges.map((mark) => ({
          letters: mark.letters,
          ...onCard(mark),
          at: onCard(mark.at ?? mark),
        })),
        font,
      )
      label(g, 'North up', panel.map.top + 16, font)
      // What the map lacks is said on it (constitution I).
      if (lacks) label(g, lacks, panel.map.top + panel.map.height - 68, font)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
      signal.throwIfAborted()
      if (!blob) throw new Error('Cannot write the PNG of the card')
      return { blob, missing: lacks, words: [...panel.words, lacks].filter(Boolean).join(' ') }
    } finally {
      close()
    }
  } finally {
    canvas.width = 0
  }
}
