# A rule that does not parse is refused

## Problem
A rule file with a syntax error passes the agent's write and `rulebook check --staged`, and then checks nothing in any session. One apostrophe in a global rule turned that rule off for every session.

Reproduced on 0.17.1 with that same file: the write is allowed, `--staged` exits 0, and `rulebook check <file>` exits 1 but prints "9 errors building" and "0 errors".

## Requirements and shapes
R1 the write is refused with the line and the parse error. R2 the commit is refused. R3 a project whose rule is already broken still commits every other file. R4 the write check stays under 350 ms.

- A: a rulebook source file that does not parse is a finding on that file. R1 to R4 pass. Selected.
- B: any rule that fails to load refuses the commit. Fails R1, and fails R3, because one broken rule stops every commit in the project.
- C: `tsc` over the rule folder. Fails R1 in dotfiles, which lists no linters and has no TypeScript install.

Boundaries: only a syntax error in a `.ts` file. A rule that parses but has a wrong key, a broken `.yml` or `.md` rule, and a broken shared file a rule imports stay as they are, because nobody has hit one landing.

## Modules
- rulebook, `engine/`: Public API unchanged. The repository has no Module.md or Capabilities.md, so this Plan writes both at the root with /module and /capabilities, and `.claude/CLAUDE.md` imports them.
  - Capabilities: the line below.
  - Depends on: `@cmodjs/core`, as today.

Overlaps: none.

## Capability changes
```diff
+ - An agent can have its write or commit refused when the rule file it holds has a syntax error.
```

## UX changes
No screen changes. The refusal uses the text every refusal has:
```
Edit to rules/bad.ts refused. Fix every error, then edit again.

  3  error  rulebook/syntax-errors  Expected "}" but found "s"
     > description: 'Say it's done.',
```
`rulebook check` on that file will count "1 error", and its load line will carry the same parse error in place of "9 errors building".

## Precedent
ESLint, which rulebook's script rules already copy. ESLint reports a file it cannot parse as an error on that file, at the line, and counts it. One deviation: ESLint gives a parse error no rule name, and rulebook's findings always carry one, so this one is `rulebook/syntax-errors`.

## Architecture
- `engine/src/check.ts`: `checkFile` will parse a `.ts` file that `isRulebookSource` already recognizes, with `Bun.Transpiler`, and add one whole-file error at the failing line. The agent's write, `--staged`, `--stdin-file-path`, and named files all go through `checkFile`, so one place covers all four.
- `engine/src/modules.ts`: `importDefault` will name the first parse error and its line.
- No new file in `engine/src/`, no new config key, no change to `src/mod.tsx`. It ships as 0.18.0, with `message-data.md`.

## Verification
- Speed: `Bun.Transpiler` takes 0.24 ms on the broken rule and 1.37 ms on `engine/src/rules.ts`, both measured. The build measures the whole write check again.
- `bun test` in the root, with three new tests that fail today: the write, the staged commit, and a commit of another file while a rule is broken.

## Done when
- `rulebook check --stdin-file-path=rules/bad.ts < rules/bad.ts` exits 1 and prints the line and the parse error.
- `rulebook check --staged` with that file staged exits 1. With only another file staged, it exits 0.
- `rulebook check rules/bad.ts` prints "1 error".
