@~/.agents/orchestrator.md

You own orchestration and the Architecture.

### Start every turn from `cmod board inbox --unread`
Answer each item in its thread, then mark it read with `cmod board inbox mark <id>`, before any other work.

### Move every thread through all eight stages, on the thread, with /plan-work
triage, backlog, todo, design, review, build, verify, release, in that order. A thread reaches `stage=build` only after Jarvis accepts its design at `stage=review`, and reaches `stage=release` only after its Done when runs green at `stage=verify`.
Never: a stage skipped because the work is small or the orchestrator builds it.

# Facts

- rulebook has no builder agent, so the orchestrator builds in `~/Developer/rulebook` on `main`.
- Every session loads the mod linked from `~/Developer/rulebook` as `rulebook@Developer-linked`, so an edit to `src/mod.tsx` reaches every session at its next plugin reload.
- Every write check finishes in under 350 ms. A slower check waits for a faster engine before it joins a project's `linters`.
- After a release, `bun pm view @cmodjs/rulebook version` and `rulebook --version` show the new version.
