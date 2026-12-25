# An agent can use a name in one edit and bring it in with the next

## Request

Jordan posted no request for this. constructor's orchestrator filed it, for a builder who hit it five times in one piece of work:

> An agent changes one file in several small edits. When the first edit uses a name and the next one adds its import, rulebook refuses the first with `bun/TS2304`, "cannot find name".

Such an edit gets a warning in place of a refusal.

> an edit that uses a name whose import comes in the agent's next edit of that file is not refused, a file that still lacks the import when the turn ends or at the commit is

The commit refuses it, as it does today.

## Related requests

Jordan wrote nothing about missing names or imports.

## Problem

An agent changes a file in small edits. It writes the code that uses a name first, and the import or the declaration next. rulebook refuses the first edit, lets the second through, and the agent sends the first again.

On Jordan's Mac, 325 edits were refused with a missing name between 2026-12-19 and 2026-12-25, of 476 refused with any type error. 297 were in Dent and 28 in constructor. In the last 12,000 messages of four such sessions, 181 edits were refused for only a missing name, and the agents sent 139 of those again word for word within their next six edits of the file.

One case: Dent's agent used `schemaLoaded` in `EditorProvider.tsx`, was refused, added its import, and sent the same edit again.

### Cause

rulebook type checks the file as each single edit leaves it. A missing name on a line the edit wrote is an error, and an error refuses the edit. The file is not finished between two edits, so the error is true for a moment only.

- With it taken away: with missing names lowered to a warning in the edit check, an edit from `= 1` to `= price` passes with the warning "Cannot find name 'price'", and the commit of that file is refused.
- With it back: the same edit is refused.

## Why

An agent spends its rounds on the work, not on sending correct code twice.

## Goal

none

## Current state

- The edit that uses the name first is refused. The edit that adds the import first passes, with a warning for an unused import.
- The same missing name on a line the edit left alone is a warning already.
- A commit that adds a missing name is refused, in Dent and in constructor, through each project's git hook.

## Solution

A missing name warns on an edit and refuses the commit. Every other type error still refuses the edit.

## User's perspective

- An agent writes its edits in either order, each once.
- It still reads the missing name at once, as a warning with its line.
- A wrong name, such as one with a typing mistake, now reaches the file with that warning, and the commit refuses it. In the four sessions, 42 of the 181 edits did not come back word for word. The agent edited the same file again after each of them.

## UX

**The case again.** The agent edits `EditorProvider.tsx` to call `schemaLoaded`. The edit passes, and its result says `warning  tsc/TS2304  Cannot find name 'schemaLoaded'.` with the line. The agent adds the import, and that edit passes. Nothing is sent twice.

**The import never comes.** The agent commits. The commit is refused with `error  tsc/TS2304  Cannot find name 'schemaLoaded'.`, as today.

rulebook has no UX.md.

## Architecture

```text
an agent's edit
  the linters check the text the edit will leave
    a missing name        -> a warning, and the edit passes   <- was a refusal
    any other type error  -> the edit is refused
a commit, `rulebook check`, a pull request
    a missing name        -> an error, as today
```

A missing name is TypeScript's `TS2304`, `TS2552`, which is the same error with a guess at the right name, and `TS18004`, the same error for `{ name }`. Both checkers of rulebook report them, as `bun/` and as `tsc/`.

1. ESLint knows a warning and an error, and this uses only those. No second system joins.
2. ESLint's Precedent holds for the whole system.
3. The work needs one fact: which errors say that a part of the change is still to come. A missing name is one, by the numbers above.
4. Today's Architecture supports it. The edit check alone knows that its text is one step of a change, so the edit check lowers the level, and the linters report the same finding everywhere.
5. No call changes.

**The other type errors stay refusals.** In the same sessions, 52 of 101 edits refused for another type error were sent again unchanged too, such as one that uses an export its module does not have yet. No agent reported those, and the same errors also catch wrong types, so this design leaves them alone.

It adds no time to a check, because it reads the findings that are there already.

**Decision added:** `0031-a-missing-name-refuses-the-commit-not-the-edit.md`

> # A missing name refuses the commit, not the edit
>
> An agent changes a file in several edits, so a name may stand in the file one edit before its import. rulebook warns of the name on the edit and refuses it at the commit, where the change is whole.
>
> Rejected: refusing the edit, because agents sent 139 of 181 such edits again unchanged; every type error as a warning, because the others catch wrong types before more code builds on them; and a check of each edited file at the end of the turn, because the commit already refuses the same error.

## rulebook, `.`

### Capabilities

```diff
  - An agent can read every rule that covers a file before it writes that file.
  - An agent can have its write refused, with the line it broke, before the file changes.
+ - An agent can use a name in one edit and bring it in with the next.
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

### Precedent

ESLint, with the deviations its Precedent.md lists. None changes.

### API

```text
- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

No entry changes.

### Depends on

cmod, as today.

## Related work

- [Bun checks JavaScript and TypeScript](../../architecture/decisions/0029-bun-checks-javascript-and-typescript.md): it stays the checker, and every other wrong type still refuses the edit.
- [Each project decides when its slow checks run](../../architecture/decisions/0017-each-project-decides-when-slow-checks-run.md): a project with no check at its commit reads a missing name from `rulebook check` or its CI.

## Overlaps

none

## Plan

1. The edit check lowers a missing name to a warning, with its test. An agent's edits pass in either order.
2. The documentation of the linters, the changelog, the Decision, and the line in Capabilities.md follow.

## Verification

- An engine test sends an edit that uses a name with no import. It passes with the warning, an edit with a wrong type in the same place is refused, and `rulebook check --staged` on the file with the missing name fails. It goes red today.

## Done when

- `bun test tests/bun.test.ts -t "before the edit that brings"` passes in `engine/`.
- `bun run test` passes.

## Revisions

2. The counts come from a second, exact run, and the design names what the other type errors do.
1. The first design.
