# Linters answer from language servers each worker keeps

`engine/src/lsp.ts` reads oxlint, Biome, and `tsc` from language servers each worker keeps per folder. oxlint has no stdin, Biome's stdin lint prints nothing, and oxlint's napi and Biome's JS API ignore config files on disk.

- Starting Biome for each write cost 400 ms.
- rulebook declares no file watching to `tsc --lsp`. A client that declares it must send every change, and `tsc` then watches the disk itself, 50 to 200 ms behind.
- oxlint and Stylelint run under rulebook's own Bun, where oxlint starts several times faster than under Node.
- `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s.

Rejected: starting each linter per write, which spends Biome's start-up on every write; and file watching in `tsc`, which answers from a disk state up to 200 ms old.
