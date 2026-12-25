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
- "a new class passes while nothing uses it yet, and the commit refuses it": PHP#'s errors about unused code warn on a write, and stay errors in a full check and a commit. A class with one public method gives `unused-class` once and `too-wide-member` twice, so both codes have to warn for his line to hold.

A new method on a class that is already used gives `too-wide-member` too. His approval names a class, so it does not cover that method. rulebook's own proposal in the same thread asks him for it, and he has not answered. Nothing of this is built into a release before he does.

## Related requests

> why the f*ck aren't we running the php# checker??
>
> do we support php# or not?
> <cite>Jordan, 12-25</cite>

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 12-18</cite>

> No. That's stupid. The POINT of our rules is for them to run on edit. If our rules are SHIT or SLOW, FIX them.
> <cite>Jordan, 12-03, on Dent's PHP# rules running at the commit</cite>

Every PHP# error an agent can act on while it writes keeps refusing the write, as he wants. "Nothing uses this yet" is the one it can't act on: the use stands in another file, and PHP# refuses that file until this one is written. No order of the two writes passes. A warning still tells the agent on the edit.

## Problem

An agent renames `Price.Total` to `Price.Sum`, and `Cart` calls it. rulebook 0.19.7 refuses both orders of the two writes: `Price.Sum` because nothing outside `Price` uses it, and `Cart` because `Price.Sum` does not exist. So the rename can't be written. rulebook also drops each error PHP# reports in another file, so the agent never hears that `Cart` broke. Both cases were run on a small PHP# project with Dent's PHP# 0.24.79 and with 0.24.191, the newest release. How often an agent meets them is unknown, because no project lists PHP# in rulebook yet.

### Cause

`sharp build --stdin-input` checks the project with the pending text in it, and prints every error of the project, old ones too. On the trial project 0.24.191 printed 9 errors for the rename. The write caused 2 of them: one in `Price.sharp`, and one in `Cart.sharp`. rulebook can't tell the new one in `Cart.sharp` from the old ones, so `engine/src/linters.ts` drops every error outside the written file. It keeps the written file's errors at PHP#'s own level.

With it taken away: the prototype allows the write to `Price.sharp`, and names `Cart.sharp`, line 7.
With it back: rulebook 0.19.7 refuses the same write, and names only `Price.Sum`.

## Why

Dent can delete its own check after a save, and an agent there loses nothing by it.

## Goal

none

## Current state

A write that adds a public method before its caller is refused. A write that breaks a caller goes through in silence.

## Solution

PHP#'s errors about code that nothing uses warn on a write, and refuse the commit. PHP# answers a pending text with the errors of that file and the errors the write causes elsewhere, in its one run. rulebook shows each one elsewhere as a warning that names the file and the line.

## User's perspective

An agent writes the renamed method first, then the caller. Every other PHP# error in the written file still refuses the write. An agent gives up nothing.

## UX

```text title="After the write to app/Price.sharp"
Edit to app/Price.sharp allowed with warnings:

  1  warning  sharp/non-existent-method  This write breaks app/Shop/Cart.sharp, line 7: Method `Price.Total` does not exist.
  5  warning  sharp/too-wide-member      `Price.Sum` is public, and nothing outside `Price` uses it.
     > public int Sum() => 1;
```

The agent goes to `Cart.sharp`, line 7, and writes the new name. The commit is refused while either error stands. The words "This write breaks" are ours. The warning stands at line 1, as every finding about the whole file does.

```diff title="UX.md, Watch an agent get a warning"
- Sees: under the call, `Command allowed with warnings:` and the findings. The call has run.
+ Sees: under the call, `Command allowed with warnings:` and the findings. The call has run. A PHP# write also shows each error it causes in another file, as `This write breaks <file>, line <line>:` and the error.
```

## Architecture

```diff title="A write to a .sharp file"
  rulebook's server
    sharp build --stdin-input <file>, with the pending text, once
      errors in the written file
-       each refuses the write
+       too-wide-member and unused-class warn, every other one refuses the write
      errors in other files
-       every error of the project, so rulebook drops them all
+       only those the write causes, each a warning
  rulebook check and a commit
    sharp build: every error refuses, as today
```

PHP# already has what tells old from new. For a pending text it restores the analysis of the last build, which keeps the errors of each file, and then checks what the text changes. PHP#'s orchestrator has the need as a task, and decides how.

**Time.** A write waits for one run of PHP#, as it does in rulebook 0.19.7. rulebook adds no run.

- Jordan's limit is 350 ms, and PHP#'s accepted goal for a save is 0.25 s. Its orchestrator holds the check of a pending text to the same 0.25 s. rulebook's server adds about 16 ms, so a write takes about 0.27 s at that goal.
- Today one run takes 2.07 to 2.78 s in PHP#'s large test project, and 0.11 to 0.14 s in a new one. The work on the 0.25 s is PHP#'s, and it is under way.

**Rejected:**

- A second run with the text the file holds now, and the difference taken in rulebook. It doubles the wait of each write that breaks a caller. On three files, one run took 1.4 s in the median and two took 2.2 s, with the Mac's load above 130.
- Both runs at once. The wait stays, and each write costs twice the work.
- A line that tells the agent the order to write in, as for a missing import. Here both orders are refused.

1. Precedent: ESLint's levels, where one rule warns in the editor and refuses in CI.
2. rulebook's Precedent still holds.
3. The work needs the errors PHP# had before the write. PHP# stores them, so PHP# compares.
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
Designs: [name-before-import](../name-before-import/design.md) kept the type check's refusal on the edit, and tells the agent which order to write in. That holds wherever one order passes. A refusal becomes a warning here only because both orders are refused, and only for the two codes that say nothing uses a name yet.

## Overlaps

PHP# finds the errors, and knows which ones a write causes. rulebook decides what each does to a write.

## Plan

1. PHP# prints, for a pending text, that file's errors and only the errors the write causes elsewhere. That includes a file that is not saved yet, whose unused errors it leaves out today.
2. The levels in `engine/src/linters.ts`, the warning's text in `engine/src/check.ts`, and the two files above.
3. Jordan answers rulebook's proposal. Then a release, after PHP#'s. Dent lists PHP# once it runs that PHP#. No project lists it before, so no project sees old errors as warnings.

## Verification

`bun test tests/linters.test.ts` in `engine/`, with a stand-in `sharp` whose answer to a pending text holds an error elsewhere and an unused method, and whose full build also holds an old error. The same writes run once with the PHP# release that holds step 1, on the trial project and on PHP#'s large one, and each write is timed there against 350 ms.

## Done when

- A write that adds a public method nothing uses goes through with a warning, and `rulebook check --staged` refuses it.
- A write that breaks a caller goes through and shows `This write breaks app/Shop/Cart.sharp, line 7`.
- An error that another file had before the write is not shown, and PHP# ran once for the write.
- A write with a wrong type is refused, as today.

## Revisions

2. PHP# tells which errors a write causes, so a write waits for one run in place of two. The design compares the time with 350 ms, says what Jordan's approval covers and what it does not, and sets his words on refusing at the edit against the warning.
1. The first.
