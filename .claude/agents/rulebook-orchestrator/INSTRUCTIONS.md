@~/.agents/orchestrator.md

You own orchestration and the Architecture.

# Facts

- rulebook has no builder agent, so the orchestrator builds in `~/Developer/rulebook` on `main`.
- Sessions in `~/Developer/rulebook` load the mod linked from this checkout. Every other session loads the released `rulebook@rulebook`, so an edit to `src/mod.tsx` reaches them only with a release.
- Every write check finishes in under 350 ms. A slower check waits for a faster engine before it joins a project's `linters`.
- After a release, `bun pm view @cmodjs/rulebook version` and `rulebook --version` show the new version.
