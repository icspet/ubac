import { describe, expect, it } from 'vitest'
import { curveLines } from './curve'
import {
  addPoint,
  answerStretch,
  clear,
  correctPoint,
  type Drawing,
  drawnLine,
  EMPTY_DRAWING,
  movePoint,
  pendingStretches,
  retryStretches,
  type Stretch,
  straightReasons,
  undo,
} from './draw'
import type { TrackPosition } from './track-layer'

const A: TrackPosition = [0.65, 42.63]
const B: TrackPosition = [0.66, 42.62]
const C: TrackPosition = [0.67, 42.61]
const D: TrackPosition = [0.68, 42.62]
/** A path from A to B that goes round a corner. */
const AB: TrackPosition[] = [A, [0.65, 42.62], B]

/** Both points beside the path. */
const NEAR = [5, 0] as const

const two = () => addPoint(addPoint(EMPTY_DRAWING, A), B)
const followed = () => addPoint(addPoint(EMPTY_DRAWING, A, true), B, true)
const stretchOf = (drawing: Drawing, i = 0) => drawing.stretches[i] as NonNullable<Stretch>
const found = () => {
  const drawing = followed()
  return answerStretch(drawing, stretchOf(drawing), { line: AB, leads: NEAR })
}
const line = (drawing: Drawing) => drawnLine(drawing).lines[0]

describe('drawing a line', () => {
  it('adds points in order', () => {
    expect(EMPTY_DRAWING.points).toEqual([])
    expect(two().points).toEqual([A, B])
    expect(two().stretches).toEqual([null])
  })

  it('moves one point and leaves the others', () => {
    expect(movePoint(two(), 0, C).points).toEqual([C, B])
  })

  it('does nothing for a point that is not there', () => {
    const drawing = two()
    expect(movePoint(drawing, 2, C)).toBe(drawing)
    expect(movePoint(drawing, -1, C)).toBe(drawing)
  })

  it('undoes the last step, whether it added, moved or cleared', () => {
    expect(undo(two()).points).toEqual([A])
    expect(undo(movePoint(two(), 1, C)).points).toEqual([A, B])
    expect(undo(clear(two())).points).toEqual([A, B])
    expect(undo(undo(undo(two()))).points).toEqual([])
  })

  it('has nothing to undo or clear when empty', () => {
    expect(undo(EMPTY_DRAWING)).toBe(EMPTY_DRAWING)
    expect(clear(EMPTY_DRAWING)).toBe(EMPTY_DRAWING)
  })

  it('never changes the drawing it was given', () => {
    const drawing = two()
    movePoint(drawing, 0, C)
    clear(drawing)
    undo(drawing)
    expect(drawing.points).toEqual([A, B])
  })

  it('is a line from two points on', () => {
    expect(drawnLine(EMPTY_DRAWING)).toEqual({ lines: [] })
    expect(line(addPoint(EMPTY_DRAWING, A))).toBeUndefined()
    expect(drawnLine(two())).toEqual({ lines: [[A, B]] })
  })

  it('is the curve through its points: what is drawn is what is measured', () => {
    const drawing = [A, B, A, C].reduce((now, p) => addPoint(now, p), EMPTY_DRAWING)
    expect(drawnLine(drawing).lines).toEqual(curveLines([[A, B, A, C]]))
  })

  it('corrects where a tap landed, in every step, without a step of its own', () => {
    const drawing = addPoint(two(), C)
    const corrected = correctPoint(drawing, drawing.points[1] as TrackPosition, [0.661, 42.621])
    expect(corrected.points).toEqual([A, [0.661, 42.621], C])
    expect(undo(corrected).points).toEqual([A, [0.661, 42.621]])
    expect(corrected.past).toHaveLength(drawing.past.length)
  })

  it('leaves a point that was moved since the tap', () => {
    const drawing = movePoint(two(), 1, C)
    expect(correctPoint(drawing, B, [1, 1]).points).toEqual([A, C])
  })
})

describe('stretches that follow paths', () => {
  it('waits for its path, straight and dashed meanwhile', () => {
    expect(pendingStretches(followed())).toEqual([{ stretch: {}, from: A, to: B }])
    expect(drawnLine(followed())).toEqual({
      lines: [[A, B]],
      dashes: { solid: [], straight: [[A, B]] },
    })
  })

  it('takes the path it is given, as it is', () => {
    expect(drawnLine(found())).toEqual({ lines: [AB] })
    expect(pendingStretches(found())).toEqual([])
  })

  it('dashes a long way in a straight line to the path, at either end', () => {
    const drawing = followed()
    const corner = AB[1] as TrackPosition
    const line = [A, corner, [0.655, 42.62], B] as TrackPosition[]
    const shown = (leads: [number, number]) =>
      drawnLine(answerStretch(drawing, stretchOf(drawing), { line, leads }))
    expect(shown([31, 5])).toEqual({
      lines: [line],
      dashes: { solid: [line.slice(1)], straight: [[A, corner]] },
    })
    expect(shown([30, 200]).dashes).toEqual({
      solid: [line.slice(0, 3)],
      straight: [line.slice(2)],
    })
  })

  it('stays straight with no path, and says why', () => {
    const drawing = followed()
    const none = answerStretch(drawing, stretchOf(drawing), { reason: 'no-path' })
    expect(drawnLine(none).dashes?.straight).toEqual([[A, B]])
    expect(straightReasons(none)).toEqual(['no-path'])
    expect(straightReasons(found())).toEqual([])
  })

  it('keeps free stretches curved and solid beside followed and straight ones', () => {
    let drawing = [B, C, D].reduce((now, p) => addPoint(now, p), found())
    drawing = addPoint(drawing, A, true)
    const { lines, dashes } = drawnLine(drawing)
    // A to B along the path, B to C twice and on to D free, then D to A waiting.
    const free = curveLines([drawing.points.slice(1, 5)])[0] as TrackPosition[]
    expect(lines).toEqual([[...AB, ...free.slice(1), A]])
    expect(dashes).toEqual({ solid: [AB, free], straight: [[D, A]] })
  })

  it('leaves the stretches already made when following is switched off or on', () => {
    const on = addPoint(two(), C, true)
    const off = addPoint(on, D, false)
    expect(off.stretches).toEqual([null, {}, null])
    expect(off.stretches[1]).toBe(on.stretches[1])
  })

  it('searches again for the stretches of a moved point, and undo needs no search', () => {
    let drawing = addPoint(found(), C, true)
    drawing = answerStretch(drawing, stretchOf(drawing, 1), { line: [B, C], leads: NEAR })
    const moved = movePoint(drawing, 0, D, true)
    expect(pendingStretches(moved).map((p) => [p.from, p.to])).toEqual([[D, B]])
    expect(moved.stretches[1]).toBe(drawing.stretches[1])
    const back = undo(moved)
    expect(back.stretches).toEqual(drawing.stretches)
    expect(drawnLine(back)).toEqual(drawnLine(drawing))
    expect(pendingStretches(back)).toEqual([])
  })

  it('makes the stretches of a point moved with following off free', () => {
    expect(movePoint(found(), 1, C, false).stretches).toEqual([null])
  })

  it('gives a late answer only to the stretch it was asked for', () => {
    const drawing = followed()
    const moved = movePoint(drawing, 1, C, true)
    const late = answerStretch(moved, stretchOf(drawing), { line: AB, leads: NEAR })
    expect(late.stretches[0]).toBe(moved.stretches[0])
    expect(drawnLine(late).lines).toEqual([[A, C]])
    // The line it was asked for has it, and undo brings it back.
    expect(drawnLine(undo(late))).toEqual({ lines: [AB] })
  })

  it('takes a cleared line back as it was, answers that came meanwhile included', () => {
    const drawing = followed()
    const cleared = answerStretch(clear(drawing), stretchOf(drawing), { line: AB, leads: NEAR })
    expect(cleared.points).toEqual([])
    expect(drawnLine(undo(cleared))).toEqual({ lines: [AB] })
  })

  it('searches again for both sides of a corrected tap', () => {
    const drawing = found()
    const corrected = correctPoint(drawing, drawing.points[1] as TrackPosition, C)
    expect(pendingStretches(corrected).map((p) => p.to)).toEqual([C])
    expect(corrected.past).toHaveLength(drawing.past.length)
  })

  it('asks again only for the stretches whose paths could not be read', () => {
    let drawing = addPoint(followed(), C, true)
    drawing = answerStretch(drawing, stretchOf(drawing, 0), { reason: 'failed' })
    drawing = answerStretch(drawing, stretchOf(drawing, 1), { reason: 'no-path' })
    const again = retryStretches(drawing)
    expect(pendingStretches(again).map((p) => [p.from, p.to])).toEqual([[A, B]])
    expect(again.stretches[1]).toBe(drawing.stretches[1])
    expect(again.past).toHaveLength(drawing.past.length)
  })
})
