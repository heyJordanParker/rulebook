# A whole-project check does only the work its rules need

## Problem

An agent that changes a rule, Skill, or CLAUDE.md every project loads owes a `rulebook check` in each of 13 projects, before and after the change. One pass took about 29 minutes, 18 of them on PHP#, so the agent finishes without the answer. Another project waits for the same check on every push, 67 to 86 s. The PHP# result is 126 MB, so its errors cannot be read.

Source: jarvis, #th_ttyypf6r3zrt, with -4ph7pj and -4pwkpj on a TypeScript project.

Measured on 0.18.6 with `--skip=agentic`, at a load of 120 to 210 on 12 cores:

| Project | Wait | Processor time | Result |
| --- | --- | --- | --- |
| PHP#, 60,923 files | 1,075 s | 200 s | 126 MB |
| a TypeScript project, without tsc | 62 to 82 s | 6.3 s | 20 KB |

The check runs on one thread, and the busy Mac gives that thread a part of one core. So the wait is the processor time, stretched. The TypeScript project waits for a processor and nothing else. Less processor time is the fix.

Three causes, each found in a profile:

1. `visited` in `engine/src/rules.ts` reads `sourceCode.ast` for every script rule. That parses each file, even for a rule that reads only lines, or that visits nodes the file's language does not have.
2. `exampleReports` proves every shared rule's examples again in every project. Some of those rules start `cmod board` for each example command, about 6 s of a 19 s run of the TypeScript project.
3. A finding quotes its whole line. One error in a 22 MB one-line file prints 22 MB.

Also: `importedFiles` tests each file's path against every Prompt glob before it looks at the file's name, 2.4 s of processor time on PHP#. A full run holds the text of every file at once, 2.1 GB on PHP#.

## rulebook

### Capabilities

none changed. The work repairs this line: "A developer can check a whole project, or only the files they name."

### Precedent

ESLint. It hands a rule the tree and never runs a plugin's own RuleTester examples in the projects that use the plugin. No new deviation.

### API changes

none. `context.sourceCode.ast` still parses when a rule reads it. A finding's `quote`, in text and in JSON, holds at most the first 500 characters of its line.

### Depends on

cmod, unchanged.

## Overlaps

none. These parts of the wait belong to other owners, who get them in the thread:

- dotfiles: `block-waits` reads the tree of every test file before it looks for a wait word. With a word test first, a sample of 3,045 PHP# files took 1.3 s of processor time in place of 2.4 s, with the same 95 findings.
- dotfiles: the step that asks for the check in every project runs `require-true-facts` too, a Claude session for each of about 50 CLAUDE.md files. A changed shared Prompt does not change what those files state, so `--skip=agentic` fits there.
- PHP#: `require-rustfmt` starts one rustfmt for each of 1,641 files, one after the other. `block-setup-specifics` reads its settings file again for each file.
- PHP#: 8,721 old notes in `docs/agents` are untracked and not ignored, so git lists them.

## UX changes

none

## Architecture

1. One Precedent: ESLint.
2. It holds for the whole system after this.
3. The work needs a file's text once, its tree only for a rule that visits a node of it, and each example proven once, where its rule lives.
4. Today's Architecture supports that. The tree is already a lazy getter, and `visited` read it too early.

- `rules.ts`: `visited` reads the tree only when the rule names a node kind that the file's language has.
- `check.ts`: a full run proves an example only when its rule's file is inside the project. For a shared rule it still asks whether the project's own command rules refuse its valid commands, so a contradiction shows where it starts. A named rule file is proven as before.
- `check.ts`: `quoted` cuts a line at 500 characters.
- `files.ts`: `importedFiles` looks at the file's name first.
- `questions.ts`: a full run holds 64 files at once, in place of all.

Decisions 0002 and 0004 stand. Refused: ESLint's `--cache`, because Jordan wrote "no caching; just the raw speed should be there". Refused: ESLint's `--concurrency`, because it adds load to a Mac that is already short of processors, and does the same work.

No write check does more work, and most do less, because a write used the same `visited`.

## Verification

- `bun test engine/tests/rules.test.ts`: three new tests fail before the change and pass after it.
- The findings of PHP#, cmod, and the TypeScript project are the same before and after, apart from the cut quotes.

## Done when

- `rulebook check --skip=agentic` on the TypeScript project, without tsc, uses under 2.5 s of processor time, from 6.3 s.
- The same check on PHP# uses less than half of its 200 s, and prints under 1 MB.
- Each finding from before is still reported.
- The change is in the rulebook version that runs on Jordan's Mac.

The dotfiles and PHP# parts then take the pass over every project the rest of the way. The thread stays open until that pass is measured.

## Revisions

1. First version.
