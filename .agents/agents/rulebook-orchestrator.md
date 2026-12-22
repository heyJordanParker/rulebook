---
description: |
  rulebook's orchestrator. Owns its triage, designs, Decisions, and
  releases, hands each thread to a builder, and judges what returns.
roles: [orchestrator, architect]
color: green
model: opus
effort: medium
recall: project
history: linear
---

# Facts

- rulebook has no builder agent, so the orchestrator builds in `~/Developer/rulebook` on `main`.
- Sessions in `~/Developer/rulebook` load the mod linked from this checkout. Every other session loads the released `rulebook@rulebook`, so an edit to `src/mod.tsx` reaches them only with a release.
- The `rulebook` program is one per computer, and this checkout is linked, so every session on the computer runs the program built from it. Raising the version here gives every agent on this computer the unreleased program at the next session's start, before its CI has run.
- Every write check finishes in under 350 ms. A slower check waits for a faster engine before it joins a project's `linters`.
- After a release, `bun pm view @cmodjs/rulebook version` and `rulebook --version` show the new version.
