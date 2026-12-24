# A developer sees how long each check takes, now and in the past

## Request

> one important thing we need for rulebook is knowledge about how long each check takes
> <cite>Jordan, 2026-12-12</cite>

`rulebook check --profile-rules` will list each rule, each linter, and each step of rulebook's own work with its time, the slowest first.

> how can we do that & based on what system precedent? that fits our application & current architecture holistically?
> <cite>Jordan, 2026-12-12</cite>

> what is the precedent for this?
> <cite>Jordan, 2026-12-24</cite>

The flag and its table copy Biome's `biome check --profile-rules`. The record of past checks copies the event log of Buck2, a build tool whose background server writes one for every command, and which `buck2 log` reads.

> does it make sense to keep history/telemetry in some place?
> <cite>Jordan, 2026-12-24</cite>

Yes. rulebook will keep one line for each check on the developer's computer, beside its record of refusals.

> I want us to be able to analyze past behavior not just time current one (timing current one is essential too for developing rules)
> <cite>Jordan, 2026-12-24</cite>

`rulebook log --profile-rules` will print the same table over the past checks of the days a developer names.

## Related requests

> I don't want to use the fucking inbox and I'm not REVIEWING YOUR GODDAMN FCUKIGN CODE.
> <cite>Jordan, 2026-12-12, on the first Proposal for this request</cite>

The Proposal will show what a developer types and sees.

## Problem

A developer whose check is slow can't see what makes it slow: a rule, a linter, or rulebook itself. On 2026-12-23 a full check of 13 projects took 31 minutes, and an agent had to read the program with a profiler to find out why. Most of the wait was rulebook's own work in one project, and partly a rule in another.

Agents also had about 29,000 calls checked a day since 2026-11-29, and nothing kept how long one took.

## Why

A developer makes the right check faster without guessing, and sees over a week of real work whether the change held.

## Goal

none

## Current state

`rulebook check` prints no time. `rulebook log` lists each refusal and `rulebook status` counts them, and neither holds how long a check took.

## Solution

One flag, `--profile-rules`. On `rulebook check` it adds a table of times under the findings. On `rulebook log` it prints that table over past checks, whose times rulebook always keeps.

## User's perspective

- A developer will see what each rule and linter costs on a project, on named files, on a commit, and on one write, and how much of a run was rulebook's own.
- They will see the same over any of the last 30 days, in one project or in all, and how long the agents waited.
- They will hand an agent the record as JSON, for any other question.
- They give up about 7 MB of disk a day, at most about 210 MB.

## UX

**A slow check of a project.** The developer runs it again with the flag:

```text
$ rulebook check --profile-rules
0 errors, 0 warnings in 1320 files

Rule execution time (33436ms in all)
    total     avg     min     max  count  rule
  23364ms    15ms  0.00ms  3548ms   1508  rulebook: parsing files
```

The first row says that parsing took 23 of the 33 seconds, so no rule is what to make faster. A `rulebook:` row is a step of rulebook's own, and `count` is how many files a rule checked.

**A new rule.** Its author times one write with `--stdin-file-path=List.tsx < List.tsx`. When `tsc` has just started, its row says so, and they run it again.

**Agents that felt slow last week.** The developer asks what they waited for:

```text
$ rulebook log --profile-rules --since=2026-12-17
287 checks, half under 19ms, 95% under 352ms
   total     avg     min     max  count  rule
 12078ms   216ms    59ms  1141ms     56  biome
  6263ms    40ms    10ms   359ms    155  shop/block-writes-by-readonly-agents
  5037ms    90ms  6.88ms   276ms     56  tsc
```

The second row is the find: one rule took 40 ms in more than half of all checks. They fix it, and ask again later with `--since` on that day. `--until` ends the days, so two runs compare two weeks.

Here `count` is how many checks the rule took 1 ms or longer in. Shorter times share one row, `every rule, when under 1ms`. These numbers are from a trial with 231 commands agents had run in Dent and 56 writes, at a load of about 170.

rulebook has no UX.md.

## Architecture

```text
an agent's write, command, reply, or Board post
  -> the server -> the project's worker checks it, each rule timed <- added
  <- the answer, as today
     then the server writes one line                               <- added

rulebook check, of a project or a commit
  -> an engine of its own, which writes one line at its end        <- added
rulebook check --profile-rules
  -> one write: the server. Every other check: an engine of its own
  <- the findings, then the table                                  <- added
rulebook log --profile-rules
  -> an engine of its own reads the days asked for                 <- added
  <- the same table

~/.local/state/rulebook/
  events.jsonl            each refusal, as today
  times/2026-12-24.jsonl  one line for each check                  <- added
```

1. ESLint, the Module's Precedent, prints a table of rule times too. No linter keeps past times, so the record copies Buck2's: written for every command with no flag, kept on the computer, the oldest deleted, and read by a `log` command, which rulebook has.
2. The Module's Precedent holds, with that one deviation.
3. The work needs one fact: how long each check and each step took. Every sum is worked out from it when asked. A refusal stays in `events.jsonl` alone, because `rulebook status` counts refusals since the first check.
4. Today's Architecture supports it: `engine/src/check.ts` starts every rule and linter, and `engine/src/state.ts` alone writes the state folder.
5. One flag asks for times, on `check` for now and on `log` for before.

**One line** holds the time of day, the session, the project, the file's path or the kind of message, the whole wait, and each rule, linter, and step of 1 ms or longer. It never holds what a command, a reply, or a file says, and it stays on the computer.

**The wait** runs from the moment the server gets the question until it answers. So it also holds the loading of a project's rules and the wait behind other agents' checks.

**How a time stays true.** For one write, and with the flag, pattern and script rules run one after the other, so each time is that rule's own. Linters and agentic rules run side by side, so their times overlap. A file is parsed once for all its rules, so parsing has its own row. A whole-project check without the flag keeps its rules side by side too, because a rule that starts a program for each file would slow it. So its line holds no single rule, only the whole time, each linter, and each step.

**What an agent waits for it:** nothing that shows. In the trial, 231 commands took 15.5 ms in the median with it and 14.6 ms without it, and 56 writes 208 and 255 ms. The answers were the same.

**What the disk holds:** 236 bytes a line, so 7 MB for 29,000 checks. The first line of a day deletes files older than 30 days. A table over 30 full days took 3.5 s.

It adds the Decision `0028-rulebook-keeps-how-long-each-check-took.md`:

> # rulebook keeps how long each check took
>
> A slow check is looked into days after it was slow, so rulebook writes one line for each check, with the time of each rule and linter of 1 ms or longer, and keeps 30 days of them on the computer. No linter keeps such a record, so it copies Buck2's event log.
>
> Rejected: an OpenTelemetry exporter, because every developer would have to run a collector to see one slow rule. Also rejected: every time however short, because times under 1 ms are 1% of the wait and most of the record.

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
- [Limits answer a measured load](../../architecture/decisions/0010-limits-answer-a-measured-load.md): so do the 30 days.

## Overlaps

none

## Plan

1. The engine times each check, and `rulebook check` takes the flag.
2. The server and the project check write each line, and `rulebook log` takes the flag. The past starts on that day.
3. The docs, the Decision, the changelog, and the marks of both Capabilities.

## Verification

- A test checks a project with one slow rule, one fast rule, and one linter. The table lists all three, the slow rule first, with the findings and exit code of a run without the flag. It fails today. It asks the same for one write, a commit, and JSON.
- A test sends the server a write, a command, and a reply. `rulebook log --profile-rules` then counts three checks, the slow rule first, and the lines hold none of the text that was sent. It fails today.
- A file from 31 days ago is gone after the next check, and `--since` and `--until` bound the days.

## Done when

- `rulebook check --profile-rules` lists each rule, linter, and step that ran, the slowest first, under the time of the whole run, for a project and for one write.
- `rulebook log --profile-rules --since=<date>` lists what each cost in the checks since that day, under how long the agents waited.

## Revisions

4. rulebook keeps the times of past checks, and `rulebook log` reads them, because Jordan asked for the past too.
3. The Problem names its measurements.
2. The table covers the whole run, because revision 1's rows hid most of a slow one.
1. The first design.
