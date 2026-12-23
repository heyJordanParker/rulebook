# The full test suite answers in about a minute

## Problem

An agent that changes rulebook waits over 5 minutes for its full suite, on every change and for as long as rulebook is developed. So agents run it less, and mistakes reach the development branch.

The limit is 90 seconds for the whole suite: the engine's types, the 252 engine and mod tests, and the program's lint and 22 tests.

Four things make it slow, or make agents stop trusting it:

- The test files run one after the other, and one file holds 152 of the 252 tests. With all files at once, that file alone still takes 489 seconds.
- Nearly every test starts the rulebook program again for each question it asks. Under load, the suite waits for the Mac to start programs.
- Some tests measure the clock, so they fail on right code when the Mac is busy.
- On a busy Mac, Biome's check can fail and leave a Biome server running. Biome's `lsp-proxy` starts the server, tries ten times, 50 ms apart, to reach it, then exits and leaves it running. In a session, the agent's write would then go in with a note that Biome did not check it.

Source: Jordan, in #th_ba7nzemff2dl-45xxpj:

> ... OUR TESTS HAVE TO BE F*CKING FAST. NOT FOR US TO FIND F*CKING EXCUSES NOT TO F*CKING RUN THEM.
> ...
> TESTS TAKE LESS THAN 2 F*CKING MINUTES. THE FULL F*CKING SUITES. TESTS ARE HOW AGENTS ITERATE ON F*CKING SHIT. NOT A F*CKING ONE-HOUR CHECK TO RUN ON DEPLOY.
> ...
> FIX THE ROOT F*CKING PROBLEMS.
> <cite>Jordan, 12-23, #th_ba7nzemff2dl-45xxpj</cite>

- "OUR TESTS HAVE TO BE F*CKING FAST" and "LESS THAN 2 F*CKING MINUTES" are the time under Done when.
- "THE FULL F*CKING SUITES" is `bun run test`, which runs every kind of test rulebook has.
- "FIX THE ROOT F*CKING PROBLEMS" is the four causes above.

## rulebook

### Capabilities

none change. "A developer can run a project's own linters through the same check as its rules" will also hold for Biome while the Mac is busy.

### Precedent

ESLint, as `Precedent.md` says. ESLint's own tests call its engine and start its program only to test the command line. These tests will do the same through the server the mod asks.

### API changes

none

### Depends on

- cmod, as today

## Overlaps

none

## UX changes

none

## Architecture

1. It copies ESLint alone, as above.
2. ESLint still holds for the whole Module, because no part a user reaches changes.
3. The work needs one fact, the answer to a question about a project. The server computes it for a session today, and the tests will read the same answer.
4. Today's Architecture supports that, with one mistake in it. A question brings its own `HOME`, and Bun's `homedir()` ignores it in a worker. So `homeFolder` in `engine/src/config.ts` will read `HOME`, and every lookup of the home folder will call it.
5. The full suite has one call, `bun run test`. It decides inside what runs side by side.

- `engine/tests/project.ts` will start one `rulebook __run_server` for each test file, and `edit`, `toolCall`, and `check` will ask it.
- `rulebook()` will still start the program for a commit check, for text on stdin, for the rules listing, and for the program's own flags.
- The tests will be split by topic into 23 files, so no file sets the time of the whole suite.
- `scripts/test.sh` will run the types, the tests, and the Rust program's checks side by side. CI will call it too.
- `engine/src/lsp.ts` will start Biome's server again when it exits before it is ready, up to five starts in all, with a wait of 500 ms that doubles. The next proxy reaches the server that is already up, and that server stops when the proxy disconnects. oxlint and `tsc` will start once, so a version with no language server gives its reason at once.
- Each linter test will stop the Biome server of its own folder when it ends.
- The memory tests will replace 30 workers in place of 400, and write 30 files in place of 150. Each written file will be dense in syntax, so one uncollected tree adds 22 MB. The tests of session slots will start 42 sessions in place of 72.
- The test of two agentic timeouts will check that the answer came before `claude` ended, in place of a limit of 3 s. The test of a 10,000-line file will limit the server's processor time to 5 s, in place of the clock.
- The test that waiting for a slot costs no timeout will use a timeout of 20 s in place of 5, so a session has 13 s to start in place of 3.
- A linter test may take 120 s in place of 30, and a config test 60 s in place of 5. No limit of rulebook itself changes.

**What it costs in time and load,** on this Mac, with a built Rust program:

| | Load at the start | Time | Failed tests | Programs left running |
| --- | --- | --- | --- | --- |
| Today | 165 to 248 | 574 s | 3 | not checked |
| Revision 1's split, before its last changes | 405 to 461 | 224 s | 2 | not checked |
| Revision 1 | 288 to 343 | 71 to 79 s | 0 | one Biome server, once |
| This revision | 220 and 256 | 41 s and 51 s | 0 | 0 |
| This revision, two suites at once | 271 | 60 s and 64 s | 0 | 0 |
| This revision, three suites at once | 235 | 92 s, 93 s, and 95 s | 1 | 0 |

- The failed test of the last row found a mistake in this design's own restart: a message to a server that had just exited failed the check. It is fixed, and a trial that forces that moment failed before the fix and passes after it. Three suites at once were not run again.
- The 224 s came from the load and from the longest files, not from the session tests. In the run of each file at a load of 400 to 490, two linter and commit files took 178 s and 171 s, and the session tests' file 128 s. All three are split now.
- No run of this revision started at a load above 400, because the Mac has not been that busy since. Two suites at once leave each one less of the processor, and that is the closest I ran.

A fresh checkout compiles the Rust program once first, which took 4 minutes at that load.

Rejected: running the files side by side and changing nothing else. It took 574 seconds, because one file holds most of the tests.

## Verification

- Each of the 252 test names of today is in the new files, except three whose names hold their new numbers: the two memory tests and the test of a 10,000-line file. Two tests are new: Biome checks a write when its first start gives up, and a TypeScript with no language server gives its reason after one start.
- Each memory test fails with its own part of the freeing taken out. With workers never stopped, 30 replacements add 210 MB against a limit of 100 MB. With syntax trees never collected, 30 writes reach 490 to 614 MB against a limit of 300 MB. With both in place, they add 4 MB and reach 212 to 234 MB.
- Biome started 64 times at low priority with today's code: 10 checks failed, and each left a server. With the restart, 80 starts: none failed, and one server stayed. In a session every project shares one Biome server, so the next check uses that one.
- `bun run test` exits with an error when a type is wrong, a test fails, or the Rust program's lint fails.

## Done when

- `time bun run test` takes under 90 seconds on this Mac while the other agents work, with 254 engine and mod tests and 22 program tests passing.
- After the run, no program the suite started is still running.
- The CI run of the same command passes.

## Revisions

- 1: the first design.
- 2: no test measures the clock where the Mac's load decides it, Biome's check starts its server again, the longest files are split, and the table holds the slowest run. The syntax tree test writes 40 files, because revision 1's 30 passed with the collection taken out: its 481 MB came from both leaks together.
- 3: only Biome's server is started again. With revision 2, a TypeScript older than its language server would have held each write for 7.5 seconds or more.
- 4: the syntax tree test keeps today's limit of 300 MB. Revision 2's limit of 220 MB failed a CI run at 235 MB with nothing leaking, because its trees were too small to tell from the server's other memory.
