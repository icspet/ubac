# Review rules

For the `reviewer` agent, the `/review` workflow and anyone reviewing a Ubac PR. The constitution
and the task's acceptance criteria are the bar; these rules say how to report against them.

- The worst failure in this repo is a map that makes a slope look gentler than it is, or missing data
  that looks like flat ground. Look for that first.
- The PR body and other agents' reports are claims. Check the ones the verdict depends on.
- Every claim about behaviour cites a file and line. If you cannot point at the line, check it or
  drop the claim.
- Blocking means it breaks the acceptance criteria, a constitution principle (cite its number) or
  correct behaviour. Taste is non-blocking.
- When a bug is one case of a pattern, say so and list the other places, so the fix covers all of
  them.
- Check that the tests would fail without the change. A test that only mirrors the code proves
  nothing.
- For UI changes, look at the visual baseline diff, not only the code.
- For TypeScript, check the rules in `.claude/skills/ubac-typescript`.
- Skip `pnpm-lock.yaml`, generated files and `__screenshots__` binaries except to confirm they
  changed when they should.
- At most five non-blocking nits. Leave the rest out.
- One review round. If the fix needs another full round, say what is missing instead.
