# A developer sees how long each check takes, now and in the past

## Request

> one important thing we need for rulebook is knowledge about how long each check takes
> <cite>Jordan, 2026-12-12</cite>

`rulebook check --profile-rules` will list each rule, each linter, and each step of rulebook's own work with its time, the slowest first.

> how can we do that & based on what system precedent? that fits our application & current architecture holistically?
> <cite>Jordan, 2026-12-12</cite>

> what is the precedent for this?
> <cite>Jordan, 2026-12-24</cite>

The flag and its table copy Biome's. The record of past checks copies the event log of Buck2, a build tool whose background server writes one for every command.

> does it make sense to keep history/telemetry in some place?
> <cite>Jordan, 2026-12-24</cite>

Yes. rulebook will keep one line for each check on the developer's computer, beside its record of refusals.

> I want us to be able to analyze past behavior not just time current one (timing current one is essential too for developing rules)
> <cite>Jordan, 2026-12-24</cite>

`rulebook log --profile-rules` will print the same table over the past checks of the days a developer names.

## Related requests

> We need a sensible architecture that allows us to track prompts, agent performance, telemetry & overall get actionable insights on how to run our agents.
>
> We need a proper extensible base so we CAN reuse the same APIs to build this on top of.
> <cite>Jordan, 2026-12-24, on a telemetry product of its own, outside cmod</cite>

rulebook will keep only what it alone knows, and give it to that product through one call.

## Problem

A developer whose check is slow can't see what makes it slow: a rule, a linter, or rulebook itself. On 2026-12-23 a full check of 13 projects took 31 minutes, and an agent had to read the program with a profiler to find out why. In PHP# it was partly one rule, which starts a formatter for each file.

Agents also had about 29,000 calls checked a day since 2026-11-29, and nothing kept how long one took.

## Why

A developer makes the right check faster, and sees over real work whether the change held.

## Goal

none

## Current state

`rulebook check` prints no time. `rulebook log` lists each refusal and `rulebook status` counts them, and neither holds how long a check took.

## Solution

One flag, `--profile-rules`. `rulebook check` then adds a table of times under the findings, and `rulebook log` prints that table over past checks, whose times rulebook always keeps.

## User's perspective

- A developer will see what each rule and linter costs on a project, on named files, on a commit, and on one write, and how much of a run was rulebook's own.
- They will see the same over any of the last 30 days on this computer, in one project or in all, and how long the agents waited.
- They give up about 7 MB of disk a day, at most about 210 MB.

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

**Agents that felt slow last week.** The developer asks what they waited for:

```text
$ rulebook log --profile-rules --since=2026-12-17
287 checks, half under 19ms, 95% under 352ms
   total     avg     min     max  count  rule
 12078ms   216ms    59ms  1141ms     56  biome
  6263ms    40ms    10ms   359ms    155  shop/block-writes-by-readonly-agents
  5037ms    90ms  6.88ms   276ms     56  tsc
```

The second row is the find: one rule took 40 ms in more than half of all checks. They fix it, and ask again later. `--until` ends the days, so two runs compare two weeks.

Here `count` is how many checks the rule took 1 ms or longer in. Shorter times share one row, `every rule, when under 1ms`. The numbers are from a trial with 231 commands agents had run in Dent and 56 writes.

rulebook has no UX.md.

## Architecture

```text
an agent's write, command, reply, or Board post
  -> the server -> the project's worker checks it, each rule timed <- added
  <- the answer, as today
     then the server writes one line                               <- added

rulebook check, of a project or a commit
  -> an engine of its own, which writes one line at its end        <- added
  <- the findings, and with the flag the table                     <- added
rulebook log --profile-rules
  -> an engine of its own reads the days asked for                 <- added
  <- the same table

~/.local/state/rulebook/
  events.jsonl            each refusal, as today
  times/2026-12-24.jsonl  one line for each check                  <- added
```

1. ESLint prints a table of rule times too. No linter keeps past times, so the record copies Buck2's: written for every command, kept on the computer, the oldest deleted, and read by a `log` command, which rulebook has.
2. It holds, with that one deviation.
3. The work needs one fact: how long each check and each step took. Every sum is worked out from it when asked. A refusal stays in `events.jsonl` alone, because `rulebook status` counts refusals since the first check.
4. Today's Architecture supports it: `engine/src/check.ts` starts every rule and linter, and `engine/src/state.ts` alone writes the state folder.
5. One flag asks for times, on `check` for now and on `log` for before.

**One line** holds the time of day, the session, the project, the file's path or the kind of message, the whole wait, and each rule, linter, and step of 1 ms or longer. It never holds what a command, a reply, or a file says, and it stays on the computer.

**The wait** runs from the moment the server gets the question until it answers. So it also holds the wait behind other agents' checks.

**How a time stays true.** Every check is timed the same way, with the flag and without it. Pattern and script rules take turns, so each time is that rule's own. A rule that waits for another program gives its turn on, and its time is that wait, as a linter's is. Linters and agentic rules run side by side, so their times overlap. A file is parsed once for all its rules, so parsing has its own row.

So the past explains a slow project check as the flag does. The table above is from a trial on PHP#. Taking turns cost no time that shows: constructor's check took 17.6 and 23.0 s with it and 18.8 and 20.0 s without, with the same findings.

**What an agent waits for it:** nothing that shows. In the trial, 231 commands took 15.5 ms in the median with it and 14.6 ms without it, and 56 writes 208 and 255 ms. The answers were the same.

**What the disk holds:** 236 bytes a line, so 7 MB for 29,000 checks. Files older than 30 days go. A table over 30 full days took 3.5 s.

It adds the Decision `0028-rulebook-keeps-how-long-each-check-took.md`:

> # rulebook keeps how long each check took
>
> A slow check is looked into days after it was slow, so rulebook keeps one line for each check, with the time of each rule and linter of 1 ms or longer, for 30 days on the computer. It copies Buck2's event log, because no linter keeps such a record.
>
> Rejected: sending the times to a telemetry collector, because a developer who has only rulebook has none. One that wants them reads `rulebook log`. Also rejected: times under 1 ms, which are 1% of the wait and most of the record.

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
- - A developer can analyze how long past checks took. (not built)
+ - A developer can analyze how long past checks took.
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

ESLint, with the deviations its Precedent.md lists, and one more:

```diff
+- Deviation: rulebook keeps the times of past checks, as Buck2 keeps its event log <- A developer can analyze how long past checks took.
```

### API

```diff
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
- - `rulebook check`: the findings of files, a commit, or text on stdin, as text or JSON.
+ - `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
+ - `rulebook log`: each refusal, ask, warning, and approval of the past, and the time each rule, linter, and step took in past checks, as text or JSON.
 - `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
 - `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
 - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
 - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
 - `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

`--profile-rules` asks for the times. With `--reporter=json` they are the key `profile`: `total`, the whole run, and `rows`, one entry per row, with `rule`, `count`, `total`, `min`, and `max`, all in milliseconds. JSON holds the times itself, so its table has no row for printing.

`rulebook log` runs today, and Module.md left it out. `rulebook log --profile-rules` takes `--since` and `--until`, each a date, and the flags `log` has: `--all` for every project, and `--json`, which prints the kept lines themselves, one check a line.

### Depends on

cmod, as today.

## Related work

- [Each project decides when slow checks run](../../architecture/decisions/0017-each-project-decides-when-slow-checks-run.md): the table shows which checks to take out of an agent's writes.

## Overlaps

The telemetry of the agents, which is planned as a product of its own, will also say how long agents wait. rulebook owns the time of each check, because it alone sees one. Each line holds the session and the time of day, so that product can put a check beside the turn that waited for it. It reads the lines with `rulebook log --profile-rules --json` on each computer.

## Plan

1. The engine times each check, and `rulebook check` takes the flag.
2. The server and the project check write each line, and `rulebook log` takes the flag. The past starts on that day.
3. The docs, the Decision, the changelog, and the marks of both Capabilities.

## Verification

- A test checks a project with one slow rule, one fast rule, and one linter. The table lists all three, the slow rule first, with the findings and exit code of a run without the flag. It fails today.
- A test sends the server a write, a command, and a reply, and checks a project. `rulebook log --profile-rules` then counts four checks, the slow rule first, and the lines hold none of the text that was sent. It fails today.
- A file from 31 days ago is gone after the next check, and `--since` and `--until` bound the days.

## Done when

- `rulebook check --profile-rules` lists each rule, linter, and step that ran, the slowest first, under the time of the whole run, for a project and for one write.
- `rulebook log --profile-rules --since=<date>` lists what each cost in the checks since that day, under how long the agents waited.

## Revisions

5. A project check keeps each rule's time as well, and the record names the telemetry product that reads it.
4. rulebook keeps the times of past checks.
3. The Problem names its measurements.
2. The table covers the whole run.
1. The first design.
