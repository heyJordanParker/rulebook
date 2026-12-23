# The full test suite answers in about a minute

## Problem

An agent that changes rulebook waits over 5 minutes for its full suite, on every change and for as long as rulebook is developed. So agents run it less, and mistakes reach the development branch.

The limit is 90 seconds for the whole suite: the engine's types, the 252 engine and mod tests, and the program's lint and 22 tests.

Two things make it slow:

- The test files run one after the other, and one file holds 152 of the 252 tests. With all files at once, that file alone still takes 489 seconds.
- Nearly every test starts the rulebook program again for each question it asks. Under load, the suite waits for the Mac to start programs.

Source: Jordan, in #th_ba7nzemff2dl-45xxpj:

> ... OUR TESTS HAVE TO BE F*CKING FAST. NOT FOR US TO FIND F*CKING EXCUSES NOT TO F*CKING RUN THEM.
> ...
> TESTS TAKE LESS THAN 2 F*CKING MINUTES. THE FULL F*CKING SUITES. TESTS ARE HOW AGENTS ITERATE ON F*CKING SHIT. NOT A F*CKING ONE-HOUR CHECK TO RUN ON DEPLOY.
> ...
> FIX THE ROOT F*CKING PROBLEMS.
> <cite>Jordan, 12-23, #th_ba7nzemff2dl-45xxpj</cite>

- "OUR TESTS HAVE TO BE F*CKING FAST" and "LESS THAN 2 F*CKING MINUTES" are the time under Done when.
- "THE FULL F*CKING SUITES" is `bun run test`, which runs every kind of test rulebook has.
- "FIX THE ROOT F*CKING PROBLEMS" is the two causes above.

## rulebook

### Capabilities

none change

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
- `rulebook.test.ts` will become eight files by topic, and the linter and memory tests get files of their own.
- `scripts/test.sh` will run the types, the tests, and the Rust program's checks side by side. CI will call it too.
- The memory tests will run 30 rounds in place of 400 and 150. The tests of session slots will start 42 sessions in place of 72.

**What it costs in time and load,** on this Mac at a load above 280, with a built Rust program:

| | Today | This design |
| --- | --- | --- |
| Full suite | over 574 s | 71 s |
| Processor time of the 152 tests in one file | 98 s | about 40 s |
| Failed tests under load | 3 | 0 |

A fresh checkout compiles the Rust program once first, which took 4 minutes at that load.

Rejected: running the files side by side and changing nothing else. It took 574 seconds, because one file holds most of the tests.

## Verification

- Each of the 252 test names of today is in the new files, except the two memory tests, whose names hold their new numbers.
- The two memory tests fail with the freeing taken out of the server: 30 replaced workers add 208 MB against a limit of 100 MB, and 30 writes reach 481 MB against a limit of 200 MB. With it, they add 4 MB and reach 120 MB.
- `bun run test` exits with an error when a type is wrong, a test fails, or the Rust program's lint fails.

## Done when

- `time bun run test` takes under 90 seconds on this Mac while the other agents work, with 252 engine and mod tests and 22 program tests passing.
- The CI run of the same command passes.

## Revisions

- 1: the first design.
