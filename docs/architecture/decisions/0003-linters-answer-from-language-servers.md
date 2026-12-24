# Linters answer from language servers each worker keeps

`engine/src/lsp.ts` reads oxlint and `tsc` from language servers each worker keeps per folder. oxlint has no stdin, and its napi ignores config files on disk. Biome starts for each write (Decision 0027).

- Starting `tsc` for each write costs seconds on a large project.
- rulebook declares no file watching to `tsc --lsp`. A client that declares it must send every change, and `tsc` then watches the disk itself, 50 to 200 ms behind.
- oxlint and Stylelint run under rulebook's own Bun, where oxlint starts several times faster than under Node.
- `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s.
- Each language server starts once, so a version with no language server gives its reason at once.

Rejected: starting `tsc` and oxlint per write, which spends their start-up on every write; and file watching in `tsc`, which answers from a disk state up to 200 ms old.
