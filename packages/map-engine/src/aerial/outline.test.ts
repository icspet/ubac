import { expect, it } from 'vitest'
import { ANDORRA_SOUTH, BORDER, FRANCE_NORTH, line, SPAIN_SOUTH } from './outline'

it('reads a line from its steps', () => {
  expect(line('-13069 430751 27 -73\n209 -66')).toEqual([
    [-1.3069, 43.0751],
    [-1.3042, 43.0678],
    [-1.2833, 43.0612],
  ])
})

it('keeps the lines whole, and joined at their ends', () => {
  expect(BORDER).toContainEqual(ANDORRA_SOUTH[0])
  expect(BORDER).toContainEqual(ANDORRA_SOUTH.at(-1))
  expect([FRANCE_NORTH[0], FRANCE_NORTH.at(-1)]).toEqual([BORDER[0], BORDER.at(-1)])
  const lines = [BORDER, FRANCE_NORTH, ANDORRA_SOUTH, SPAIN_SOUTH]
  expect(lines.map((points) => points.length)).toEqual([472, 92, 57, 8])
})
