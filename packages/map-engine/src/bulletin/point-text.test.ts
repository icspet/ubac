import { describe, expect, it } from 'vitest'
import { doubtText, NO_PROBLEM_HERE, problemsText } from './point-text'
import type { Bulletin, Problem } from './read'

const problem = (name: string, extra: Partial<Problem> = {}): Problem => ({
  name,
  aspects: ['N', 'NE'],
  lower: undefined,
  upper: undefined,
  period: 'all_day',
  ...extra,
})

const bulletin = (extra: Partial<Bulletin>): Bulletin => ({
  source: { name: undefined, url: undefined },
  validFrom: undefined,
  validTo: undefined,
  danger: null,
  problems: [problem('Wind slab')],
  aspects: undefined,
  ...extra,
})

const says = (b: Bulletin, matched: Problem[] | null) => problemsText(b, matched)

describe('what the card says of the problems', () => {
  it('says the level still applies where no published problem matches', () => {
    expect(NO_PROBLEM_HERE).toBe(
      'The bulletin names no problem for this aspect and elevation. The danger level still applies.',
    )
    expect(says(bulletin({}), [])).toBe(NO_PROBLEM_HERE)
  })

  it('names each problem with its published aspects', () => {
    const later = problem('Wet snow', { aspects: undefined, period: 'later' })
    expect(says(bulletin({}), [problem('Wind slab'), later])).toBe(
      'Wind slab: N NE. Wet snow (later): aspects not given.',
    )
    const all = problem('New snow', { aspects: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] })
    expect(says(bulletin({}), [all])).toBe('New snow: all aspects.')
  })

  it('counts them when there are too many for the card', () => {
    const three = ['a', 'b', 'c'].map((name) => problem(name))
    expect(says(bulletin({}), three)).toBe('3 problems for this point. See the details.')
  })

  it('tells unreadable, none listed and prone aspects apart', () => {
    expect(says(bulletin({ problems: null }), null)).toMatch(/cannot be read.*still applies/)
    expect(says(bulletin({ problems: [] }), [])).toMatch(/lists no avalanche problems/)
    expect(says(bulletin({ problems: [], aspects: ['N', 'NW'] }), [])).toBe(
      'Prone aspects, whole region: N NW. The danger level still applies.',
    )
    expect(says(bulletin({ problems: [], aspects: null }), [])).toMatch(/prone aspects cannot/i)
  })

  it('never reads as permission (constitution I)', () => {
    const texts = [
      NO_PROBLEM_HERE,
      says(bulletin({ problems: [] }), []),
      says(bulletin({ problems: null }), null),
      ...(
        ['treeline', 'near-bound', 'no-bounds', 'gap', 'differs', 'day-highest', 'unrated'] as const
      ).map(doubtText),
    ]
    for (const text of texts) {
      expect(text).not.toMatch(/\b(safe|safer|good|great|stable|fine|ok|easy|recommended|only)\b/i)
    }
  })
})

it('never leaves "No distinct avalanche problem" on its own', () => {
  const problem = {
    name: 'No distinct avalanche problem',
    aspects: undefined,
    lower: undefined,
    upper: undefined,
    period: 'all_day' as const,
  }
  const text = problemsText(
    {
      source: { name: undefined, url: undefined },
      validFrom: undefined,
      validTo: undefined,
      danger: null,
      problems: [problem],
      aspects: undefined,
    },
    [problem],
  )
  expect(text).toMatch(/The danger level still applies\.$/)
})
