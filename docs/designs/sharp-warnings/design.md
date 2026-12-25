# An agent hears which other file its PHP# write breaks

## Request

Jordan approved Dent's proposal to check PHP# through rulebook on 12-25. It said rulebook's check lacks this:

> - an error that a write causes in another file is shown

PHP# prints that error, and rulebook shows it as a warning under the write.

The proposal's other line, a new class that nothing uses yet, is about what PHP# calls an error. PHP#'s orchestrator has it as a task of its own.

> wait what does rulebook have to do with this?
>
> this looks like a hack not solving the root cause?
>
> shape this better
> <cite>Jordan, 12-25, on revision 2's proposal</cite>

rulebook has only this part to do: it asks PHP# about each write, and shows the answer. Revision 2's list of PHP# error codes leaves rulebook.

## Related requests

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 12-18</cite>

> No. That's stupid. The POINT of our rules is for them to run on edit. If our rules are SHIT or SLOW, FIX them.
> <cite>Jordan, 12-03, on Dent's PHP# rules running at the commit</cite>

## Problem

An agent drops `Price.total`, and `Cart` still calls it. PHP# reports the broken call in `Cart.sharp`. rulebook 0.19.7 drops that error, so the write goes through in silence, and the agent learns of it at the commit. It was run on a small PHP# project. How often an agent meets it is unknown, because no project lists PHP# in rulebook yet. Dent's own check shows such errors today, and goes once Dent lists PHP# in rulebook.

### Cause

`sharp build --stdin-input` printed every error of the project, old ones too, so rulebook could not tell which ones a write caused. It keeps only the errors of the written file. PHP# has since changed: its next release prints an error in another file only when the write causes it.

With it taken away: the prototype keeps the errors of other files, and names `Cart.sharp`, line 7.
With it back: rulebook 0.19.7 names nothing.

## Why

An agent repairs what it broke in its next step, in place of at the commit.

## Goal

none

## Current state

A write that breaks a caller goes through in silence.

## Solution

rulebook shows each error PHP# reports in another file as a warning that names the file and the line. It never refuses the write, because the repair belongs in the other file.

## User's perspective

An agent reads what its write broke, and where. Every PHP# error in the written file still refuses the write. An agent gives up nothing.

## UX

```text title="After a write to app/Price.sharp that drops total"
Edit to app/Price.sharp allowed with warnings:

  1  warning  sharp/non-existent-method  This write breaks app/Cart.sharp, line 7: Method `Price.total` does not exist.
```

The agent goes to `Cart.sharp`, line 7. Jordan approved this with Dent's proposal. The words "This write breaks" are ours. The warning stands at line 1, as every finding about the whole file does.

```diff title="UX.md, Watch an agent get a warning"
- Sees: under the call, `Command allowed with warnings:` and the findings. The call has run.
+ Sees: under the call, `Command allowed with warnings:` and the findings. The call has run. A PHP# write also shows each error it causes in another file, as `This write breaks <file>, line <line>:` and the error.
```

## Architecture

```diff title="A write to a .sharp file, and who decides what"
  PHP#, `sharp build --stdin-input <file>`, once
    finds the errors of the text, and those it causes in other files
    says how bad each one is
  rulebook
    refuses the write for an error in the written file
-   drops an error in another file
+   shows an error in another file as a warning
```

The boundary: PHP# knows what each error means, and rulebook knows what an error does to a write. rulebook names no PHP# error.

**Time.** PHP# runs once for a write, as today, so this adds no wait. The 0.25 s that PHP# aims for is its own work.

1. Precedent: ESLint, whose findings each name a file, a line, and a level.
2. It still holds.
3. The work needs the errors a write causes elsewhere. PHP# works them out.
4. Today's Architecture supports it: a finding holds its file already.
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

Decisions: none about errors in another file.
Designs: none.

## Overlaps

none

## Plan

1. rulebook keeps the errors of other files, in `engine/src/linters.ts`, and words the warning, in `engine/src/check.ts`.
2. A release, after the PHP# that prints only what a write causes. No project lists PHP# before it, so nobody sees old errors as new ones.

## Verification

`bun test tests/linters.test.ts` in `engine/`, with a stand-in `sharp` whose answer holds an error in another file. The same write then runs once with the PHP# release, on a project whose third file holds an old error.

## Done when

- A write that breaks a caller goes through and names the file, the line, and PHP#'s error.
- An old error of another file is not shown, and PHP# ran once for the write.
- A write with a wrong type is refused, as today.
- `engine/src` names no PHP# error code.

## Revisions

4. Only the error in another file is left. When unused code is an error is PHP#'s to decide, in a task of its own. Refused in revision 3: one design held two tasks, and rulebook owns one of them.
3. PHP# decides what other files can still settle. Refused in revision 2: Jordan saw a hack in rulebook, with the cause left in PHP#.
2. PHP# tells which errors a write causes, so a write waits for one run in place of two.
1. The first.
