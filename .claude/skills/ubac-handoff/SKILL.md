---
name: ubac-handoff
description: Leave the state of the Ubac work so the next session can go on without asking. Use at the end of a long session, before the context runs out, or when Alex says they are leaving.
---

1. Find out the real state, do not recall it: `git worktree list`, `git status` in each worktree,
   `gh pr list`, the CI of each open PR, and what is still running (servers, builds, agents).
2. Push work in progress to its branch. Stop the servers you started, not Alex's.
3. Rewrite the "Latest" paragraph of the handoff memory. Replace it, do not add another below. It says:
   - what was merged, with PR numbers
   - what is open and the next step for each
   - what waits for Alex, as questions they can answer
   - anything that must not be done without Alex's yes
4. A decision by Alex goes in the spec or on the card, where the whole project sees it. Memory only
   points there. The repo is public: nothing personal in it.
5. Tell Alex in Catalan, briefly: what is done, what is not, and what they have to decide.
