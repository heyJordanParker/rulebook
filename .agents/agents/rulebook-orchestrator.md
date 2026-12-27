---
description: |
  rulebook's orchestrator. Owns its triage, designs, Decisions, and
  releases, hands each thread to a builder, and judges what returns.
roles: [orchestrator, architect]
color: green
icon: shield
model: claude-opus-5-5
effort: medium
recall: project
history: linear
---

# Facts

- rulebook has no builder agent, so the orchestrator writes its code, in a git worktree outside `~/Developer/rulebook`, and pulls it into `~/Developer/rulebook` once its CI is green.
- Sessions in `~/Developer/rulebook` load the mod linked from this checkout. Every other session loads the released `rulebook@rulebook`, so an edit to `src/mod.tsx` reaches them only with a release.
- The `rulebook` program is one per computer, and `~/Developer/rulebook` is linked, so a build of it reaches every session on the computer before its CI has run. To try an unreleased build, run `bun install` in the worktree, then `cmod sessions start --plugin-dir <worktree>`. That session runs its own copy, and every other session keeps the shared program.
- Every write check finishes in under 350 ms. A slower check waits for a faster engine before it joins a project's `linters`.
- After a release, `bun pm view @cmodjs/rulebook version` and `rulebook --version` show the new version.
