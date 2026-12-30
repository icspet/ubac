import assert from 'node:assert/strict'
import { test } from 'node:test'
import { specProblems } from './check-specs.mjs'
import { assign, checkSame, PART_BUDGET, report, testsOf } from './e2e-shard.mjs'

const listing = {
  suites: [
    {
      title: 'a.spec.ts',
      specs: [
        {
          title: 'one',
          file: 'a.spec.ts',
          tests: [
            { projectName: 'desktop', results: [{ duration: 1500 }, { duration: 500 }] },
            { projectName: 'mobile' },
          ],
        },
      ],
      suites: [
        {
          title: 'group',
          specs: [{ title: 'two', file: 'a.spec.ts', tests: [{ projectName: 'desktop' }] }],
        },
      ],
    },
  ],
}

test('reads the tests of a report, with their retries', () => {
  assert.deepEqual(testsOf(listing), [
    { id: '[desktop] › a.spec.ts › one', seconds: 2 },
    { id: '[mobile] › a.spec.ts › one', seconds: 0 },
    { id: '[desktop] › a.spec.ts › group › two', seconds: 0 },
  ])
})

test('deals by time, a new test counting as the median, each test once', () => {
  const ids = ['slow', 'mid', 'new', 'quick', 'quicker']
  const bins = assign(ids, { slow: 60, mid: 20, quick: 10, quicker: 5, gone: 30 }, 2)
  assert.deepEqual(
    bins.map((b) => [b.ids, b.seconds]),
    [
      [['slow'], 60],
      [['mid', 'new', 'quick', 'quicker'], 55],
    ],
  )
  checkSame(
    ids,
    bins.flatMap((b) => b.ids),
    'parts',
  )
})

test('fails when a test is left out, runs twice or is not asked for', () => {
  assert.throws(() => checkSame(['a', 'b'], ['a'], 'x'), /missing: b/)
  assert.throws(() => checkSame(['a'], ['a', 'a'], 'x'), /twice: a/)
  assert.throws(() => checkSame(['a'], ['a', 'c'], 'x'), /unexpected: c/)
  assert.throws(() => checkSame(['a', 'a'], ['a'], 'x'), /share a name/)
})

test('warns about a part and a test over budget', () => {
  const slow = structuredClone(listing)
  slow.suites[0].specs[0].tests[0].results = [{ duration: (PART_BUDGET + 1) * 1000 }]
  const { summary, warnings } = report(slow, 'part 1')
  assert.match(summary, /### part 1: 3 tests, 361 s/)
  assert.equal(warnings.length, 2)
  assert.deepEqual(report(listing, 'part 1').warnings, [])
})

test('a spec chooses its map, sets no time limit and saves no picture of its own', () => {
  const good = "import { test } from './test'\ntest.use({ map: 'light' })\n"
  assert.deepEqual(specProblems('a.spec.ts', good), [])
  assert.equal(specProblems('a.spec.ts', "import { test } from './test'\n").length, 1)
  assert.equal(
    specProblems('a.spec.ts', `${good}import { test } from '@playwright/test'`).length,
    1,
  )
  assert.equal(specProblems('a.spec.ts', `${good}test.setTimeout(1)`).length, 1)
  assert.equal(
    specProblems('a.spec.ts', `${good}test.describe.configure({ timeout: 1 })`).length,
    1,
  )
  const saved = "await page.screenshot({ path: test.info().outputPath('a.png') })"
  assert.equal(specProblems('a.spec.ts', `${good}${saved}`).length, 1)
  assert.deepEqual(specProblems('perf.spec.ts', `${good}test.setTimeout(1)`), [])
})
