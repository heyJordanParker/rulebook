# Engine tests ask one running server per file, and every file runs at once

Most engine tests started `rulebook` for each question, so the suite spent its time starting programs. Now `engine/tests/project.ts` starts one `rulebook __run_server` per test file and asks it, as `src/mod.tsx` does in a session.

- One question to a fresh process cost 107 ms of processor time, and to the server 57 ms with a new project.
- The largest file held 152 of the 252 tests and ran alone for minutes, so the tests are split into 23 files by topic, none longer than about 40 s, and `bun test --parallel` runs one file per core.
- The memory tests need 30 worker replacements, not 400, and 40 writes of a 100 KB file, not 150. With the workers never stopped, 30 replacements add 210 MB, over the limit of 100 MB. With the syntax trees never collected, 40 writes reach 285 to 307 MB, over the limit of 220 MB, and with them collected, 147 to 160 MB.
- A test bounds processor time or an event, never the clock, because the clock runs on while a busy Mac gives the test no processor.

Rejected: `test.concurrent`, because the tests of a file share one home folder.

Rejected: `parallel` in `bunfig.toml`, which Bun 1.4.4 ignores, so the flag lives in `scripts/test.sh`, which `bun run test` runs.
