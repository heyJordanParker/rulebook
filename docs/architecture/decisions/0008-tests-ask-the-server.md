# Engine tests ask one running server per file, and every file runs at once

Most engine tests started `rulebook` for each question, so the suite spent its time starting programs. Now `engine/tests/project.ts` starts one `rulebook __run_server` per test file and asks it, as `src/mod.tsx` does in a session.

- One question to a fresh process cost 107 ms of processor time, and to the server 57 ms with a new project.
- The largest file held 152 of the 252 tests and ran alone for minutes, so the tests are split into 16 files by topic, and `bun test --parallel` runs one file per core.
- The memory tests need 30 rounds, not 400 and 150. With the freeing taken out, 30 worker replacements add 208 MB, over the limit of 100 MB, and 30 writes of a 100 KB file reach 481 MB, over the limit of 200 MB.

Rejected: `test.concurrent`, because the tests of a file share one home folder.

Rejected: `parallel` in `bunfig.toml`, which Bun 1.4.4 ignores, so the flag lives in `scripts/test.sh`, which `bun run test` runs.
