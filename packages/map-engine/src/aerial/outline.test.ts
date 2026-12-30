import { expect, it } from 'vitest'
import { ANDORRA_SOUTH, BORDER, line, SPAIN_SOUTH } from './outline'

it('reads a line from its steps', () => {
  expect(line('-13069 430751 27 -73\n209 -66')).toEqual([
    [-1.3069, 43.0751],
    [-1.3042, 43.0678],
    [-1.2833, 43.0612],
  ])
})

it('keeps the ends of Andorra on the border', () => {
  expect(BORDER).toContainEqual(ANDORRA_SOUTH[0])
  expect(BORDER).toContainEqual(ANDORRA_SOUTH.at(-1))
  expect([BORDER.length, SPAIN_SOUTH.length]).toEqual([472, 8])
})
