# An agent can write a new PHP# method before its first caller, and hears which other file its write breaks

## Request

Jordan approved Dent's proposal to check PHP# through rulebook on 12-25. It said rulebook's check lacks two things:

> - an error that a write causes in another file is shown
> - a new class passes while nothing uses it yet, and the commit refuses it

- The first: PHP# prints it, and rulebook shows it as a warning.
- The second: PHP# warns about it in a text that is not saved yet, and `sharp build` still refuses it.

> wait what does rulebook have to do with this?
> <cite>Jordan, 12-25, on revision 2's proposal</cite>

rulebook asks PHP# about each write and shows the answer. Which error means "not finished yet" is PHP#'s to say, so revision 2's list of PHP# error codes leaves rulebook.

> this looks like a hack not solving the root cause?

It was one. rulebook turned two PHP# errors into warnings by their names, as Dent's own check does with a list of its own. The cause stands in PHP# and is fixed there once.

> shape this better

Four shapes are compared under Architecture. The rename leaves this design, because `sharp rename` does it.

## Related requests

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 12-18</cite>

> No. That's stupid. The POINT of our rules is for them to run on edit. If our rules are SHIT or SLOW, FIX them.
> <cite>Jordan, 12-03, on Dent's PHP# rules running at the commit</cite>

Every error an agent can act on while it writes keeps refusing the write. "Nothing uses this yet" is the one it can't act on, because PHP# refuses the caller until this file is written. The agent still reads it on the edit, as a warning.

> I want to have an edit function that allows for typical agentic work that would be slow – stuff like renames & whatnot
> <cite>Jordan, 12-23</cite>

He answered PHP#'s proposal for `sharp rename` with "Build it" on 12-24.

## Problem

An agent adds `Price.sum` for `Cart` to call, and rulebook 0.19.7 refuses both orders of the two writes. In `Price.sharp` nothing outside `Price` uses `Price.sum`. In `Cart.sharp` the method `Price.sum` does not exist. So no agent can add a method or a class that another file will use.

Dent hit it again and again while its own check worked this way. Its postmortems of November name `StripeResponses.sharp`, `ColumnCasts.unproven`, `SchemaService.warm`, and `VariantDescriptions.sharp`, each refused because its caller came in a later save. Dent then taught its check to let such a save pass. Moving to rulebook's check would bring the refusals back.

rulebook also drops each error PHP# reports in another file, so an agent never hears that its write broke a caller.

### Cause

PHP# answers two questions with one word, `error`: is this text wrong, and is the program finished. "Nothing outside `Price` uses it" is about the whole program. PHP# works it out in a pass of its own over every file's uses, in `unused_members.rs`. `sharp build` judges a finished program, so an error is right there. `sharp build --stdin-input` judges a file that is still being written, so the same error refuses a correct step.

With it taken away: the prototype gives `too-wide-member` and `unused-class` the level `warning` on a write, and both files can be written.
With it back: PHP# 0.24.191 prints an error for either order, and rulebook refuses the write.

## Why

An agent can build a feature that spans two files in the order it writes them. Dent can delete its own check after a save, with its list of PHP# errors.

## Goal

none

## Current state

A write that adds a public method or a class before its caller is refused. A write that breaks a caller goes through in silence.

## Solution

PHP# says which of its errors other files can still settle. For a text that is not saved yet it prints those as warnings, and `sharp build` prints them as errors, as today. rulebook shows each finding as PHP# gives it. An error in another file shows as a warning that names the file and the line, and never refuses the write.

## User's perspective

An agent writes the new method, then its caller. Every other PHP# error in the written file still refuses the write, and the commit still refuses what nothing uses. An agent gives up nothing.

## UX

```text title="After a write to app/Price.sharp that adds sum and drops total"
Edit to app/Price.sharp allowed with warnings:

  1  warning  sharp/non-existent-method  This write breaks app/Cart.sharp, line 7: Method `Price.total` does not exist.
  5  warning  sharp/too-wide-member      `Price.sum` is public, and nothing outside `Price` uses it.
     > public int sum() => 1;
```

The agent goes to `Cart.sharp`, line 7. The commit is refused while either error stands. Jordan approved the warnings for a new class and a broken caller. He has not answered for a new method on a class already in use.

```diff title="UX.md, Watch an agent get a warning"
- Sees: under the call, `Command allowed with warnings:` and the findings. The call has run.
+ Sees: under the call, `Command allowed with warnings:` and the findings. The call has run. A PHP# write also shows each error it causes in another file, as `This write breaks <file>, line <line>:` and the error.
```

## Architecture

```diff title="A write to a .sharp file, and who decides what"
  PHP#, `sharp build --stdin-input <file>`, once
    wrong in the text: an error
    broken by the text in another file: an error in that file
+   other files can still settle it: a warning
  rulebook
-   turns two PHP# errors into warnings, by their codes   <- revision 2
    refuses the write for an error in the written file
+   shows an error in another file as a warning
  PHP#, `sharp build`, in a full check and a commit
    each of them is an error, as today
```

The fault today: a fact about the whole program is judged while the program is half written. The boundary: PHP# knows what each error means, and rulebook knows what an error does to a write.

The shapes compared:

- **A, rulebook lists PHP#'s codes** (revision 2): refused. Dent holds a second list, and each new caller of PHP# needs a third.
- **B, PHP# gives the level:** selected. One place says what "not finished yet" is, and every caller gets it.
- **C, only `sharp rename`:** refused. It changes a name everywhere, and a new method still can't be written before its caller.
- **D, rulebook checks once the agent stops:** refused. It goes against his words of 12-03.

**Time.** PHP# runs once for a write, as today, and choosing a level adds no work. His limit is 350 ms. PHP#'s accepted goal is 0.25 s, and rulebook's server adds about 16 ms. One run takes 2.07 to 2.78 s in PHP#'s large test project today, and that work is under way in PHP#.

1. Precedent: the Rust compiler, which PHP# copies for how an error reads. It warns about code nothing uses, and a project's CI can refuse the warning.
2. rulebook's Precedent, ESLint, still holds: it shows the level a rule gives.
3. The work needs one fact, whether other files can settle an error. PHP# holds it.
4. Today's Architecture supports it: a PHP# error has a level, and rulebook reads it.
5. No call is added.

New refusals: none. Decisions added: none.

## PHP#, `sharp/mago` in its own repository

### Capabilities

```diff title="Capabilities.md, Build"
  A PHP# developer can check a project.
+ A PHP# developer can check a text before it is saved, and tell what is wrong from what is still to be written.
```

Every other line stays.

### Precedent

The Rust compiler for how an error reads, unchanged.

### API

`sharp build --stdin-input <file>` keeps its form, and its answer holds the level. PHP#'s orchestrator decides which errors other files can settle.

### Depends on

Unchanged.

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

Decisions: none about how a linter's levels are read.
Designs: [name-before-import](../name-before-import/design.md) kept the type check's refusal and names the order that passes. Here no order passes.

## Overlaps

PHP#, Dent's own check, and revision 2 each say what "nothing uses this yet" means for a write. PHP# owns it from now on, and Dent's check goes.

## Plan

1. PHP# gives those errors the level `warning` for a pending text.
2. rulebook shows an error in another file as a warning, and its list of PHP# codes goes.
3. Both release, PHP# first. Then Dent lists PHP# in rulebook.

## Verification

- `sharp build --stdin-input app/Price.sharp` with a new method prints `warning`, and `sharp build` of the saved project prints `error`.
- `bun test tests/linters.test.ts` in `engine/`, with a stand-in `sharp` that prints those levels. The same writes then run once with the PHP# release, each timed against 350 ms.

## Done when

- A write that adds a public method nothing uses goes through with a warning, and `rulebook check --staged` refuses it.
- A write that breaks a caller goes through and names the file and the line. An old error of another file is not shown.
- A write with a wrong type is refused, as today.
- `engine/src` names no PHP# error code.

## Revisions

3. PHP# decides what other files can still settle, and rulebook's list of PHP# codes goes. The rename goes to `sharp rename`. Refused in revision 2: Jordan saw a hack in rulebook, with the cause left in PHP#.
2. PHP# tells which errors a write causes, so a write waits for one run in place of two.
1. The first.
