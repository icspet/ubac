import { describe, expect, it } from 'vitest'
import { clearOffset } from './inset'

describe('clearOffset', () => {
  const free = { top: 80, bottom: 80, left: 32, right: 32 }

  it('keeps the middle when nothing covers it', () => {
    expect(clearOffset(free, 400, 800, 50)).toEqual([0, 0])
  })

  it('moves no more than it takes to leave a sheet', () => {
    // The sheet starts at 300: the mark must be at 250 or above.
    expect(clearOffset({ ...free, bottom: 500 }, 400, 800, 50)).toEqual([0, -150])
  })

  it('leaves a panel on the right', () => {
    expect(clearOffset({ ...free, right: 200 }, 400, 800, 50)).toEqual([-50, 0])
  })

  it('takes the middle of what is left when there is too little', () => {
    expect(clearOffset({ ...free, top: 100, bottom: 640 }, 400, 800, 50)).toEqual([0, -270])
  })
})
