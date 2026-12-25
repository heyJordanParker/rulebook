# An agent can rename a PHP# method across two files, and hears which other file its write breaks

## Request

Dent's orchestrator proposed that PHP# checks each write in Dent through rulebook. Its proposal said:

> Two things work today that rulebook's check lacks, and I will ask rulebook for both before the late errors go:
>
> - an error that a write causes in another file is shown
> - a new class passes while nothing uses it yet, and the commit refuses it

> Approved.
> <cite>Jordan, 12-25, on that proposal</cite>

- "an error that a write causes in another file is shown": the agent reads it as a warning under its write.
- "a new class passes while nothing uses it yet, and the commit refuses it": PHP#'s two errors about unused code warn on a write, and stay errors in a full check and a commit.

## Related requests

> why the f*ck aren't we running the php# checker??
>
> do we support php# or not?
> <cite>Jordan, 12-25</cite>

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 12-18</cite>

rulebook's own proposal in the same thread shows both changes with their wording. Jordan has not answered that one.

## Problem

An agent renames `Price.Total` to `Price.Sum`, and `Cart` calls it. rulebook 0.19.7 refuses both orders of the two writes: `Price.Sum` because nothing outside `Price` uses it, and `Cart` because `Price.Sum` does not exist. So the rename can't be written. rulebook also drops each error PHP# reports in another file, so the agent never hears that `Cart` broke. Both cases were run on a small PHP# project with Dent's PHP# 0.24.79. How often an agent meets them is unknown, because no project lists PHP# in rulebook yet.

### Cause

`sharp build --stdin-input` checks the whole project with the pending text in it. `engine/src/linters.ts` keeps the errors of the written file alone, each at PHP#'s own level.

With it taken away: the prototype allows the write to `Price.sharp`, and names `Cart.sharp`, line 7.
With it back: rulebook 0.19.7 refuses the same write, and names only `Price.Sum`.

## Why

Dent can delete its own check after a save, and an agent there loses nothing by it.

## Goal

none

## Current state

A write that adds a public method before its caller is refused. A write that breaks a caller goes through in silence.

## Solution

PHP#'s errors about code that nothing uses warn on a write, and refuse the commit. An error that the write causes in another file is a warning that names the file and the line.

## User's perspective

An agent writes the renamed method first, then the caller. Every other PHP# error in the written file still refuses the write. An agent gives up nothing.

## UX

```text title="After the write to app/Price.sharp"
Edit to app/Price.sharp allowed with warnings:

  1  warning  sharp/non-existent-method  This write breaks app/Shop/Cart.sharp, line 7: Method `Price.Total` does not exist.
  5  warning  sharp/too-wide-member      `Price.Sum` is public, and nothing outside `Price` uses it.
     > public int Sum() => 1;
```

The agent goes to `Cart.sharp`, line 7, and writes the new name. The commit is refused while either error stands. Both changes are in the proposal Jordan approved. The words "This write breaks" are ours. The warning stands at line 1, as every finding about the whole file does.

```diff title="UX.md, Watch an agent get a warning"
- Sees: under the call, `Command allowed with warnings:` and the findings. The call has run.
+ Sees: under the call, `Command allowed with warnings:` and the findings. The call has run. A PHP# write also shows each error it causes in another file, as `This write breaks <file>, line <line>:` and the error.
```

## Architecture

```diff title="A write to a .sharp file"
  rulebook's server
    sharp build --stdin-input <file>, with the pending text
      errors in the written file
-       each refuses the write
+       too-wide-member and unused-class warn, every other one refuses the write
      errors in other files
-       dropped
+       none, or the write is refused already: done
+       else: sharp build --stdin-input <file>, with the text the file holds now
+         an error in both runs was there before, so it is dropped
+         an error only in the first run is a warning
  rulebook check and a commit
    sharp build: every error refuses, as today
```

PHP#'s check of a pending text prints every error of the project, old ones too. On the trial project it printed 8, of which the write caused 1. So the second run tells which errors the write causes. A file that does not exist yet counts as empty in it.

The second run happens only when another file has an error and the written file has none that refuses. A project with no errors pays it only for a write that breaks something. Both runs share the project's one time limit. One run took 0.18 to 0.30 s on a project of three files. In a project whose other files hold errors, each allowed write takes two runs, until they are fixed.

1. Precedent: ESLint's levels, where one rule warns in the editor and refuses in CI. The second run copies nothing. rulebook compares a commit with `HEAD` in the same way.
2. rulebook's Precedent still holds.
3. The work needs PHP#'s errors with the write and without it. Neither is stored.
4. Today's Architecture supports it. `LinterFinding` holds its file already.
5. No call is added.

New refusals: none. Decisions added: none.

## rulebook, the repository root

### Capabilities

```diff title="Capabilities.md"
  An agent can have its write refused, with the line it broke, before the file changes.
+ An agent can hear which other files its PHP# write breaks.
```

Every other line stays.

### Precedent

ESLint, unchanged.

### API

Unchanged. `Module.md` lists it.

### Depends on

cmod, unchanged.

## Related work

Decisions: [0003](../../architecture/decisions/0003-linters-answer-from-language-servers.md) keeps language servers for linters that have one. PHP# answers a pending text from its command, so it stays one.
Designs: [name-before-import](../name-before-import/design.md) let an agent write a name before its import in TypeScript. This does the same for a PHP# method before its caller.

## Overlaps

PHP# finds the errors. rulebook decides what each does to a write.

## Plan

1. The levels and the second run, in `engine/src/linters.ts`, and the warning's text in `engine/src/check.ts`.
2. The two files above, then a release. Dent then lists PHP# once it runs the newest PHP#.

## Verification

`bun test tests/linters.test.ts` in `engine/`, with a stand-in `sharp` that prints an old error elsewhere, a new one elsewhere, and an unused method. The same writes run once with Dent's real PHP#.

## Done when

- A write that adds a public method nothing uses goes through with a warning, and `rulebook check --staged` refuses it.
- A write that breaks a caller goes through and shows `This write breaks app/Shop/Cart.sharp, line 7`.
- An error that another file had before the write is not shown.
- A write with a wrong type is refused, as today.

## Revisions

1. The first.
