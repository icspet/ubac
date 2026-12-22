import { describe, expect, it } from 'vitest'
import { addPoint, clear, drawnLines, EMPTY_DRAWING, movePoint, undo } from './draw'
import type { TrackPosition } from './track-layer'

const A: TrackPosition = [0.65, 42.63]
const B: TrackPosition = [0.66, 42.62]
const C: TrackPosition = [0.67, 42.61]

const two = () => addPoint(addPoint(EMPTY_DRAWING, A), B)

describe('drawing a line', () => {
  it('adds points in order', () => {
    expect(EMPTY_DRAWING.points).toEqual([])
    expect(two().points).toEqual([A, B])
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
    expect(drawnLines([])).toEqual([])
    expect(drawnLines([A])).toEqual([])
    expect(drawnLines([A, B])).toEqual([[A, B]])
  })
})
