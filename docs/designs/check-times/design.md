# A developer sees how long each check takes

## Request

> one important thing we need for rulebook is knowledge about how long each check takes
> <cite>Jordan, 2026-12-12</cite>

`rulebook check --profile-rules` will list each rule, each linter, and each step of rulebook's own work with the time it took, the slowest first.

> how can we do that & based on what system precedent? that fits our application & current architecture holistically?
> <cite>Jordan, 2026-12-12</cite>

It will copy Biome's `biome check --profile-rules`: the flag, its table, and its order. `rulebook check` already takes its flags from Biome.

> propose
> <cite>Jordan, 2026-12-12</cite>

The Proposal for this design goes to him once the design is accepted.

## Related requests

> I don't want to use the fucking inbox and I'm not REVIEWING YOUR GODDAMN FCUKIGN CODE.
>
> I'm here for CAPABILITY & ARCHITECTURAL BIG FUCKIING PICTURE SHIT. NOT TO BE YOUR FUCKING SECRETATRY.
> <cite>Jordan, 2026-12-12, on the first Proposal for this request</cite>

The Proposal will reach him on the Board, and will show what a developer types and sees.

> The POINT of our rules is for them to run on edit.
> <cite>Jordan, 2026-12-03</cite>

The same flag will time one write, on the server that checks the agents' writes.

## Problem

A developer whose check is slow can't see what makes it slow: a rule, a linter, or rulebook itself. On 2026-12-23 a full check of 13 projects took 31 minutes, and an agent had to read the program with a profiler to find out why. In constructor, most of the wait was rulebook's own work, such as parsing files that no rule needed parsed: without `tsc`, the check fell from 62 to 14 seconds once that work was gone. In PHP#, which took 18 of the 31 minutes, some of the wait was also in rules, such as one that starts a formatter for each of 1,641 files. How often developers outside this business look for this is unknown.

## Why

A developer makes the right check faster, or takes it out of the agents' writes, without guessing. When rulebook itself is slow, they leave their rules alone and report it.

## Goal

none

## Current state

`rulebook check` prints the findings and no time. `rulebook status` counts how often each rule fired.

## Solution

One flag, `--profile-rules`, on every form of `rulebook check`. It adds a table under the findings that accounts for the whole run: each rule, each linter, and each step of rulebook's own work.

## User's perspective

- A developer will see what each rule and each linter costs on a whole project, on the files they name, on a commit, and on one write.
- They will see how long the whole run took, and how much of it no rule or linter caused.
- The findings and the exit code will stay the same with the flag and without it.
- A check without the flag will do no more work than today.
- rulebook will keep no history of times. Each table shows the run that printed it.

## UX

A developer's check of a project takes half a minute. They run this:

```text
$ rulebook check --profile-rules
0 errors, 0 warnings in 1320 files

Rule execution time (33436ms in all)
    total     avg     min     max  count  rule
  23364ms    15ms  0.00ms  3548ms   1508  rulebook: parsing files
   2531ms  1.92ms  0.00ms  1300ms   1320  rulebook: freeing memory
   1409ms    10ms  0.00ms   252ms    135  shop/block-waits
```

These are the times of the trial, without `tsc`, on the version before the speed fix of 2026-12-23. The first line says that parsing took 23 of the 33 seconds, so no rule is what to make faster. The version after the fix shows 811 ms of parsing in a run of 3,524 ms.

A row that starts with `rulebook:` is a step of rulebook's own: parsing files, freeing memory, loading configs and rules, finding files, proving rules' examples, printing the findings, and everything else. `count` is how many files a rule checked, or how many times a linter or a step ran.

An agent's writes feel slow. They check one file the way a write of it is checked:

```text
$ rulebook check --profile-rules --stdin-file-path=List.tsx < List.tsx
Rule execution time (62ms in all)
   total     avg     min     max  count  rule
    62ms    62ms    62ms    62ms      1  biome
    40ms    40ms    40ms    40ms      1  tsc
    25ms    13ms  0.50ms    25ms      2  rulebook: parsing files
```

So the write waits 62 ms, and `tsc` runs beside Biome and adds nothing to it.

The first check after a break starts `tsc`, and its row says so:

```text
Rule execution time (2549ms in all)
   total     avg     min     max  count  rule
  2260ms  2260ms  2260ms  2260ms      1  tsc (first start)
```

They run the command again to see what every later write waits for.

rulebook has no UX.md.

## Architecture

```text
rulebook check --profile-rules
  -> one write (--stdin-file-path): the server that checks the agents' writes
     every other check: an engine of its own            (both as today)
       the engine keeps a list of times for this run    <- added
         each pattern or script rule  runs alone, timed <- added
         each agentic rule and linter runs beside the
                                      others, timed     <- added
         each step of rulebook's own  timed             <- added
         the run, from start to end   timed             <- added
  <- the findings, then the table, the slowest first    <- added
```

1. It copies Biome's rule profile: the flag, the columns, and the order. Biome times only its own rules and leaves parsing out. rulebook adds a row for each linter it starts, because the request names each check, and a row for each step of its own. ESLint, the Module's Precedent, reports the parsing and the whole time beside its rules in `--stats` too.
2. The Module's Precedent holds. ESLint prints such a table too, behind the `TIMING` environment variable. rulebook takes its check flags from Biome, and a flag shows in `--help`.
3. The work needs one fact: when each check and each step started and ended. The rows and the whole time are worked out from it, and it lives as long as the run.
4. Today's Architecture supports it. Every rule and linter already starts from one file, `engine/src/check.ts`.
5. One flag does it, on the command a developer already runs.

**How a time stays true.** Rules of many files take turns on one thread, so a clock around one rule would also count the others' work. With the flag, pattern and script rules run one after the other, so each time is that rule's own. Agentic rules and linters wait on other programs, so they still run side by side, and their times overlap.

**How the table covers the whole run.** A file is parsed once for all its rules, so its parsing is taken out of the rule that asked first and gets the row `rulebook: parsing files`. The time in which nothing timed ran is `rulebook: everything else`. So a slow run always shows its cause or shows that no check caused it. Linters and agentic rules overlap, so the rows can add up to more than the run.

**How one write's time stays true.** The question goes to the server that agents' writes ask, so `tsc` and oxlint are as loaded as they are for an agent. The trial took 8 Dent files and asked its server 48 times each way. The table showed 78 ms in the median and 237 ms at the 95th percentile. The same files as agents' writes took 82 and 208 ms.

**The time it takes:** a trial checked a project of 1,319 files at a load of about 54. It took 9.5 s with the flag and 11.4 s without it, and printed the same findings. So the flag's cost is smaller than what the load changes between two runs.

It adds no Decision, no file in a project, and no stored data.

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

ESLint, with the deviations its Precedent.md lists. None is added. The command's flags stay Biome's.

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
- [Limits answer a measured load](../../architecture/decisions/0010-limits-answer-a-measured-load.md): the table is a way to measure.

## Overlaps

none

## Plan

1. The engine times each check, and the program takes the flag. A developer then has the table.
2. The docs, the changelog, and the Capability's mark.

## Verification

- A new engine test checks a project with one slow rule, one fast rule, and one linter. The table lists all three, the slow rule above the fast one, and the findings and exit code equal those of a run without the flag. It fails today, because the flag is unknown.
- The same test asks for one write on stdin, a named file, a commit, and JSON.
- A second test checks a project whose rules do almost nothing and whose files are long. `rulebook: parsing files` stands above every rule.
- A third test asks the server twice about one file with `tsc` on. Only the first table says `tsc (first start)`.
- The comparison of 48 checks and 48 agents' writes runs again on the finished build.
- `bun run test` passes in the root, no slower than before.

## Done when

- `rulebook check --profile-rules` on a project lists each rule, linter, and step that ran, the slowest first, under the time of the whole run.
- `rulebook check --profile-rules --stdin-file-path=<file>` lists the ones a write of that file runs, and its whole time is what a write of that file waits.
- Both print the findings and exit as they do without the flag.

## Revisions

3. The Problem says which project each cause was measured in. The design is the same.
2. The table covers the whole run, rulebook's own steps included. One write is timed on the server agents use, and a linter's first start is named. Revision 1 was refused because its rows hid most of a slow run, and because its `tsc` time came from a fresh start that a usual write does not wait for.
1. The first design.
