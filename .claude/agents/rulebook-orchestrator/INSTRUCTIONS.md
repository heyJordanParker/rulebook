@~/.agents/orchestrator.md

You own orchestration and the Architecture.

# Facts

- rulebook has no builder agent yet. The orchestrator builds in `~/Developer/rulebook` on `main`.
- Every session loads the mod linked from `~/Developer/rulebook` as `rulebook@Developer-linked`, so an edit to `src/mod.tsx` reaches every session at its next plugin reload.
- Jordan's bar for checks, 12-18: "our checker should, overall, be instant & take less than 350ms". A write check that runs longer waits for a faster engine before it joins a project's `linters`.
- After a release, `bun pm view @cmodjs/rulebook version` and `rulebook --version` show the new version.
- Jarvis reviews designs.
