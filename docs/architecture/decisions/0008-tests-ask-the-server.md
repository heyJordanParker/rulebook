# Engine tests ask one running server per file, and every file runs at once

Most engine tests started `rulebook` for each question, so the suite spent its time starting programs. Now `engine/tests/project.ts` starts one `rulebook __run_server` per test file and asks it, as `src/mod.tsx` does in a session.

- One question to a fresh process cost 107 ms of processor time, and to the server 57 ms with a new project.
- The largest file held 152 of the 252 tests and ran alone for minutes, so the tests are split into 23 files by topic, none longer than about 40 s, and `bun test --parallel` runs one file per core.
- The memory tests need 30 worker replacements, not 400, and 30 writes of a 100 KB file, not 150. With the workers never stopped, 30 replacements add 210 MB, over the limit of 100 MB. The file is dense in syntax, so one tree holds 22 MB: with the trees never collected, 30 writes reach 490 to 614 MB, over the limit of 300 MB, and with them collected, 212 to 234 MB.
- A test bounds processor time or an event, never the clock, because the clock runs on while a busy Mac gives the test no processor.

Rejected: `test.concurrent`, because the tests of a file share one home folder.

Rejected: `parallel` in `bunfig.toml`, which Bun 1.4.4 ignores, so the flag lives in `scripts/test.sh`, which `bun run test` runs.
