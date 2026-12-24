/** What the point card says about a bulletin (spec 014). Every word is checked in the tests. */
import type { Doubt } from './at-point'
import { ASPECTS, type Aspect, type Bulletin, NO_DISTINCT_PROBLEM, type Problem } from './read'

/** A point outside every published problem still has the danger level (spec 014, FR-002). */
export const NO_PROBLEM_HERE =
  'The bulletin names no problem for this aspect and elevation. The danger level still applies.'

export const STILL = 'The danger level still applies.'

/** More than this does not fit on the card, and none may be cut off: they are counted instead. */
const NAMED_ON_CARD = 2

const DOUBTS: Record<Doubt, string> = {
  treeline: 'Treeline not placed, highest shown',
  'near-bound': 'Near a band limit, highest shown',
  'no-height': 'Elevation unknown, highest shown',
  'no-bounds': 'Elevation not given, highest shown',
  gap: 'No band at this height, highest shown',
  differs: 'Sources differ, highest shown',
  'day-highest': 'Highest of the day in the region',
  unrated: 'A band here has no rating',
}

export const doubtText = (doubt: Doubt) => DOUBTS[doubt]

const letters = (aspects: readonly Aspect[] | undefined) => {
  if (!aspects) return 'aspects not given'
  return aspects.length === ASPECTS.length ? 'all aspects' : aspects.join(' ')
}

const when = { all_day: '', earlier: ' (earlier)', later: ' (later)' }

/**
 * `matched`: the problems of the point, or null when the bulletin has no readable list. The prone
 * aspects of Météo-France are for the whole region: they are given as published, the same for
 * every point, so that none reads as outside them.
 */
export function problemsText(bulletin: Bulletin, matched: readonly Problem[] | null): string {
  if (matched === null) return `The problems cannot be read here. ${STILL}`
  if (bulletin.problems?.length === 0) {
    if (bulletin.aspects === null) return `The prone aspects cannot be read here. ${STILL}`
    if (bulletin.aspects) {
      return `Prone aspects, whole region: ${bulletin.aspects.join(' ')}. ${STILL}`
    }
    return `The bulletin lists no avalanche problems. ${STILL}`
  }
  if (matched.length === 0) return NO_PROBLEM_HERE
  if (matched.length > NAMED_ON_CARD) {
    return `${matched.length} problems for this point. See the details.`
  }
  const named = matched.map((p) => `${p.name}${when[p.period]}: ${letters(p.aspects)}.`).join(' ')
  return quietProblem(matched) ? `${named} ${STILL}` : named
}

/** The one problem name that could read as a permission: it never stands without the level. */
export const quietProblem = (problems: readonly Problem[]) =>
  problems.some((p) => p.name === NO_DISTINCT_PROBLEM)
