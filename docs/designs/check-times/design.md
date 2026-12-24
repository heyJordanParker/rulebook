# A developer sees how long each check takes

## Request

> one important thing we need for rulebook is knowledge about how long each check takes
> <cite>Jordan, 2026-12-12</cite>

`rulebook check --profile-rules` will list each rule, each linter, and each step of rulebook's own work with its time, the slowest first.

> how can we do that & based on what system precedent? that fits our application & current architecture holistically?
> <cite>Jordan, 2026-12-12</cite>

> what is the precedent for this?
> <cite>Jordan, 2026-12-24</cite>

The flag and its table copy Biome's.

> does it make sense to keep history/telemetry in some place?
> <cite>Jordan, 2026-12-24</cite>

Yes, in agent-inspector, the app he is to approve with the one architecture. rulebook keeps no second copy.

> I want us to be able to analyze past behavior not just time current one (timing current one is essential too for developing rules)
> <cite>Jordan, 2026-12-24</cite>

This design times the current check. The past belongs to agent-inspector, to which rulebook will report each check once it exists.

## Related requests

> sync this with the big architectural redesign
> <cite>Jordan, 2026-12-24</cite>

The history left this design for that reason.

## Problem

A developer whose check is slow can't see what makes it slow: a rule, a linter, or rulebook itself. On 2026-12-23 a full check of 13 projects took 31 minutes, and an agent had to read the program with a profiler to find out why. In PHP# it was partly one rule, which starts a formatter for each file.

## Why

A developer makes the right check faster, and times a new rule before it slows their agents.

## Goal

none

## Current state

`rulebook check` prints no time.

## Solution

One flag, `--profile-rules`. `rulebook check` then adds a table of times under the findings.

## User's perspective

- A developer will see what each rule and linter costs on a project, on named files, on a commit, and on one write, and how much of a run was rulebook's own.

## UX

**A slow check of a project.** The developer runs it with the flag:

```text
$ rulebook check --profile-rules
35 errors, 0 warnings in 60 files

Rule execution time (12505ms in all)
    total     avg     min     max  count  rule
  10969ms   183ms    53ms   708ms     60  sharp/require-rustfmt
    907ms   907ms   907ms   907ms      1  rulebook: loading configs and rules
```

The first row is the rule to make faster. A `rulebook:` row is a step of rulebook's own.

**A new rule.** Its author times one write with `--stdin-file-path=List.tsx < List.tsx`.

rulebook has no UX.md.

## Architecture

```text
rulebook check, of a project, a commit, or one write
  -> its engine runs each rule and linter, each timed   <- added
  <- the findings, and with the flag the table          <- added
```

1. ESLint prints a table of rule times too.
2. It holds, with no new deviation.
3. The work needs one fact: how long each step of this run took. Nothing is stored.
4. Today's Architecture supports it: `engine/src/check.ts` starts every rule and linter.
5. One flag asks for the times.

**How a time stays true.** Pattern and script rules take turns, so each time is that rule's own. A rule that waits for another program gives its turn on, and its time is that wait, as a linter's is. Linters and agentic rules run side by side, so their times overlap. A file is parsed once for all its rules, so parsing has its own row.

The table above is from a trial on PHP#. Taking turns cost no time that shows: constructor's check took 17.6 and 23.0 s with it and 18.8 and 20.0 s without, with the same findings.

An agent's write is timed only when somebody runs it with the flag, so agents wait for nothing.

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
 - A developer can run a project's own linters through the same check as its rules.
 - A developer can fail a pull request that weakens a rule without a reason.
 - A developer can let one refused call through once.
 - A developer can see how often each rule fired.
- - A developer can see how long each check takes. (not built)
+ - A developer can see how long each check takes.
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

ESLint, with the deviations its Precedent.md lists.

### API

```diff
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
- - `rulebook check`: the findings of files, a commit, or text on stdin, as text or JSON.
+ - `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
 - `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
 - `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
 - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
 - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
 - `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

`--profile-rules` asks for the times. With `--reporter=json` they are the key `profile`: `total`, the whole run, and `rows`, one entry per row, with `rule`, `count`, `total`, `min`, and `max`, all in milliseconds. JSON holds the times itself, so its table has no row for printing.

### Depends on

cmod, as today.

## Related work

- [Each project decides when slow checks run](../../architecture/decisions/0017-each-project-decides-when-slow-checks-run.md): the table shows which checks to take out of an agent's writes.

## Overlaps

agent-inspector will keep the times of past checks. rulebook owns the time of the check that just ran.

## Plan

1. The engine times each check, and `rulebook check` takes the flag, with its docs, the changelog, and the Capability's mark.

## Verification

- A test checks a project with one slow rule, one fast rule, and one linter. The table lists all three, the slow rule first, with the findings and exit code of a run without the flag. It fails today.

## Done when

- `rulebook check --profile-rules` lists each rule, linter, and step that ran, the slowest first, under the time of the whole run, for a project and for one write.

## Revisions

6. The history of times left for agent-inspector.
5. A project check keeps each rule's time as well, and the record names the telemetry product that reads it.
4. rulebook keeps the times of past checks.
3. The Problem names its measurements.
2. The table covers the whole run.
1. The first design.
