import { describe, expect, it } from 'vitest'
import { highlightParts } from './highlight'

describe('highlightParts', () => {
  it('bolds the words of the query that the name starts with', () => {
    expect(highlightParts("Vall d'Ordino", 'ordino')).toEqual([
      { text: "Vall d'", bold: false },
      { text: 'Ordino', bold: true },
    ])
  })

  it('ignores case and accents, and keeps the name as written', () => {
    expect(highlightParts('Ordino-Arcalís', 'ordino arcalis')).toEqual([
      { text: 'Ordino', bold: true },
      { text: '-', bold: false },
      { text: 'Arcalís', bold: true },
    ])
  })

  it('bolds a prefix of a word', () => {
    expect(highlightParts('Chamonix', 'cham')).toEqual([
      { text: 'Cham', bold: true },
      { text: 'onix', bold: false },
    ])
  })

  it('returns the whole name unbolded when nothing matches', () => {
    expect(highlightParts('Zermatt', 'aneto')).toEqual([{ text: 'Zermatt', bold: false }])
  })

  it('does not treat query characters as a pattern', () => {
    expect(highlightParts('A (b)', '(b')).toEqual([
      { text: 'A (', bold: false },
      { text: 'b', bold: true },
      { text: ')', bold: false },
    ])
  })
})
