# A commit and a write are refused for their errors while a file has a syntax error

## Request

No post of the Architect asks for this fix. It brings back what a project loses when it moves to `bun`:

> A developer can have a commit refused for an error the commit adds.
> <cite>Capabilities.md</cite>

A commit will be refused for its syntax error and for each type error beside it.

## Related requests

> Bun checks them, and nothing stays loaded. Writing a file again takes about 250 ms.
> That's better; it's faster in all other ways
>
> finish the work
> <cite>Jordan, 2026-12-24</cite>

Bun stays the only checker, and nothing will stay loaded.

> The POINT of our rules is for them to run on edit.
> <cite>Jordan, 2026-12-03</cite>

A write will be checked while another file is broken.

## Problem

A developer commits a file that does not parse together with a file that has a type error. With `oxlint` and `tsc` the commit is refused. With `bun` it passes, with a note that `bun` did not run. constructor hit it on 2026-12-24, and its commit passed with 45 planted errors. An agent's write of a type error passes the same way while another file is broken. How often a project holds a broken file is unknown. No project can leave `oxlint` and `tsc` until this is fixed.

### Cause

`bun check` stops before it checks any type when one file of the project has a syntax error, as `tsc` does. rulebook then throws away what `bun check` and `bun lint` did report, and counts the linter as one that did not run, which refuses nothing.

With it taken away: the fixed code refuses the same commit for both files, and the write for its type error.

With it back: on 0.19.0 the two tests of this design fail, the commit exits 0, and the write is allowed.

## Why

The last check before a commit holds, so nobody pushes a file that does not run.

## Goal

none

## Current state

One syntax error turns `bun` off for a whole project. The commit and the write go through with a note.

## Solution

When `bun check` stops, rulebook will keep the syntax errors it names, and start `bun check` a second time on the files that do parse, named one by one. `--no-follow-imports` lets Bun check a file that imports the broken one, from what it could read of it.

## User's perspective

- A developer will have a commit refused for its syntax error, and hear of the type errors in every other file in the same answer.
- An agent will hear of the errors in its own file while another file is broken, also when it imports that file.
- A commit that leaves an old syntax error alone will be refused only for its own errors.
- While a file is broken, a write will wait about a second longer. It takes as long as today once the file is fixed.
- One case still ends in a note: a write while a file that declares global types, such as a `.d.ts`, has a syntax error. The types of every other file are unknown then. The commit is still refused for that syntax error.

## UX

A developer stages `src/a.ts` with a syntax error and `src/b.ts` with a wrong type, and commits. The commit is refused with `bun/syntax` in the first and `bun/TS2322` in the second.

rulebook has no UX.md, and no screen changes.

## Architecture

```text
a write, a commit, or a full check
  -> bun check on the project
       <- every type error, and nothing more to do
       <- or: stopped at a syntax error
            -> bun check --listFilesOnly
            <- the project's files
            -> bun check --no-follow-imports, naming the files that parse
               a write names its own file and the files that declare global types
            <- their type errors
  <- the syntax errors and the type errors, each file's syntax error once
```

1. It copies how TypeScript's own language server answers: each file has its errors, whatever another file holds.
2. The Module's Precedent still holds.
3. The work needs the files that parse and one answer about them. Nothing is stored.
4. Today's Architecture supports it.
5. No call changes.

**The time a write waits:** nothing changes while every file parses. While one is broken, at a load of 84 on constructor, the stopped check took 0.5 s, the list of files 0.5 s, and the second check 0.4 s, against 0.1 s for a write with nothing broken.

**The Decision it changes**, 0029, gains this paragraph:

> Bun checks no types while one file of the project does not parse. rulebook then names the files that do parse to a second start of Bun, so one broken file hides no error of another. Such a write waits about a second longer.

## rulebook, `.`

### Capabilities

```diff
 - An agent can read every rule that covers a file before it writes that file.
 - An agent can have its write refused, with the line it broke, before the file changes.
 - An agent can have its final reply refused, so it writes the reply again.
 - An agent can have a shell command, a tool call, or a Board post refused before it runs.
 - An agent can have its write or commit refused when the rule file it holds has a syntax error.
 - A developer can have a commit refused for an error the commit adds.
 - A developer can check a whole project, or only the files they name.
 - A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
 - A developer can run a project's own linters through the same check as its rules.
 - A developer can fail a pull request that weakens a rule without a reason.
 - A developer can let one refused call through once.
 - A developer can see how often each rule fired.
 - A developer can see how long each check takes.
 - A developer can keep a slow rule out of an agent's writes.
 - A developer can set how long a check may take.
 - A developer can ban comments that switch a rule off.
 - A developer can use the same rules in every agent harness rulebook hooks.
 - A rule author can write a rule as a pattern, a script, or a check an agent runs.
 - A rule author can have Jev check a rule in place of Claude.
 - A rule author can check any file, in any language.
 - A rule author can compare a file with what it held before the write.
 - A rule author can choose whether a rule refuses a write or only warns.
 - A rule author can turn a rule on for one folder, one project, or every project.
 - A rule author can turn a rule on for only the agents that hold a role.
 - A rule author can name what a rule found in its message and its fix.
 - A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
 - A mod author can set which rules check each session.
 - A mod author can have rules check the messages their mod sends.
 - A mod author can read the results of a `/rulebook` run, and hear when they change.
```

No line changes. The commit line holds again for `bun`.

### Precedent

ESLint, with the deviations its Precedent.md lists. None is added.

### API

```diff
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
 - `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
 - `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
 - `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
 - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
 - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
 - `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

No call changes.

### Depends on

cmod, as today.

## Related work

- [Bun checks JavaScript and TypeScript](../../architecture/decisions/0029-bun-checks-javascript-and-typescript.md) made `bun` the one checker. This design closes the gap that kept a project on `tsc`.

## Overlaps

none

## Plan

1. The second check, with its tests. A commit and a write are then refused for their own errors.
2. The docs, the changelog, and the Decision.

## Verification

- `bun test tests/bun.test.ts -t "parse|syntax"` in `engine/` passes, and fails without the fix.
- In a copy of Dent and of constructor with one file broken, a write of each sampled file, those that import the broken one included, is refused for a planted type error and passes without it.
- With each file of both projects named alone beside the global type files, `bun check` reports no error the whole project does not have.
- `bun run test` passes in the root.

## Done when

- A commit with a syntax error in one file and a type error in another exits 1 and names both: `bun test tests/bun.test.ts -t commit`.
- A write of a type error is refused while another file does not parse: `bun test tests/bun.test.ts -t parse`.

## Revisions

1. The first design.
