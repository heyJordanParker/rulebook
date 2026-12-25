# Each rule's time in `rulebook check --profile-rules` is its own

## Request

No post of the Architect asks for this fix. It brings back what a line of Capabilities.md promises:

> A developer can see how long each check takes.
> <cite>Capabilities.md</cite>

Each row of the table will show the time of the rule it names.

## Related requests

none

## Problem

A developer reads the table to find the rule that makes a check slow. In a fresh check, fast rules can show the slow rule's time too, so the table names the wrong rules. On Linux this happened in 5 of 20 fresh checks: two rules of 0.1 ms showed 125 to 140 ms beside one rule of 120 ms. When a fast rule ends up above the slow one, rulebook's own test of the table fails. The first try to release 0.19.2 stopped at that test on 2026-12-25.

### Cause

The first script rule of a fresh check loads ast-grep, the parser that rules read code with. While it waits for that file, the profiler lets the next rule start. Then the slow rule runs, and its time counts for every rule that has started.

With it taken away: with ast-grep loaded before the first rule starts, 0 of 20 fresh checks on Linux show it, and no fast rule takes more than 0.7 ms.

With it back: 5 of 20 show it.

The failed release run kept only the name of the test. That it failed on the order of the rows is worked out from these runs.

## Why

The table names the rule to make faster, so a developer does not work on the wrong one.

## Goal

none

## Current state

The table is right once a server has loaded ast-grep, and wrong by chance in a fresh check.

## Solution

rulebook will load ast-grep before the first rule of a file starts, and count that load under the row `rulebook: loading rules`, which already holds it for pattern rules.

## User's perspective

- Each rule's row shows only its own time.
- The row `rulebook: loading rules` holds the load in the check that does it. Before, the first script rule carried that time. No row is added.

## UX

A developer runs `rulebook check --profile-rules`. The slow rule stands at the top, and the fast ones show under a millisecond.

rulebook has no UX.md, and no screen changes.

## Architecture

```diff
 checkFile
+  each script rule loads the file's parser      <- "rulebook: loading rules", once per process
   each rule runs in its own turn                <- one row a rule
```

1. It copies ESLint's `TIMING`, which times each rule alone, after the parser has loaded.
2. The Module's Precedent still holds.
3. The work needs the start and the end of each rule. Nothing new is stored.
4. Today's Architecture supports it. A parser is now loaded before the rules, and no longer inside one.
5. No call changes.

**The time a check waits:** nothing is added. The same load runs once, only when a script rule covers a file that ast-grep reads, as today.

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

No line changes.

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

- [How long each check takes](../check-times/design.md) added the table.

## Overlaps

none

## Plan

1. The load before the rules, with its test and the changelog. The table is then right in every check.

## Verification

- 20 fresh checks on Linux with one rule of 120 ms and two fast ones show no fast rule above 20 ms.
- `bun run test` passes in the root.

## Done when

- In a fresh check, a fast rule beside a rule of 120 ms does not carry its time: `bun test tests/check.test.ts -t profile` in `engine/`.

## Revisions

1. The load counts under a row the table has. Revision 1 gave it a new row, which nobody asked for.
2. The first design.
