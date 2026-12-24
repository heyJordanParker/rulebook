# A developer sees how long each check takes

## Request

> one important thing we need for rulebook is knowledge about how long each check takes
> <cite>Jordan, 2026-12-12</cite>

`rulebook check --profile-rules` will list each rule and each linter with the time it took, the slowest first.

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

The same flag will time one write, with the rules and linters an edit runs.

## Problem

A developer whose check is slow can't see which rule or linter makes it slow. On 2026-12-23 a full check of 13 projects took 31 minutes, and an agent had to read the program with a profiler to find the rules behind it. How often developers outside this business look for this is unknown.

## Why

A developer makes the right check faster, or takes it out of the agents' writes, without guessing.

## Goal

none

## Current state

`rulebook check` prints the findings and no time. `rulebook status` counts how often each rule fired.

## Solution

One flag, `--profile-rules`, on every form of `rulebook check`. It adds a table of times under the findings.

## User's perspective

- A developer will see what each rule and each linter costs on a whole project, on the files they name, on a commit, and on one write.
- The findings and the exit code will stay the same with the flag and without it.
- A check without the flag will do no more work than today.
- rulebook will keep no history of times. Each table shows the run that printed it.

## UX

A developer's check of a project feels slow. They run this:

```text
$ rulebook check --profile-rules
0 errors, 0 warnings in 1319 files

Rule execution time (does not include parsing)
   total     avg     min     max  count  rule
  3160ms  3160ms  3160ms  3160ms      1  tsc
   378ms  1.08ms  0.07ms   126ms    349  shop/storage-boundary
   151ms   151ms   151ms   151ms      1  oxlint
```

`tsc` is the first line, so `tsc` is what to make faster. `count` is how many files a rule checked, or how many times a linter ran.

An agent's writes feel slow. They check one file the way a write of it is checked:

```text
$ rulebook check --profile-rules --stdin-file-path=List.tsx < List.tsx
Rule execution time (does not include parsing)
   total     avg     min     max  count  rule
   875ms   875ms   875ms   875ms      1  tsc
   235ms   235ms   235ms   235ms      1  biome
  3.06ms  3.06ms  3.06ms  3.06ms      1  shop/limit-statements
```

rulebook has no UX.md.

## Architecture

```text
rulebook check --profile-rules
  -> the engine keeps a list of times for this run       <- added
       each pattern or script rule  runs alone, timed    <- added
       each agentic rule and linter runs beside the
                                    others, timed        <- added
       parsing and memory cleaning  are left out         <- added
  <- the findings, then the table, the slowest first     <- added
```

1. It copies Biome's rule profile whole. Biome times its own rules, and rulebook also adds a row for each linter it starts, because the request names each check.
2. The Module's Precedent holds. ESLint prints such a table too, behind the `TIMING` environment variable. rulebook takes its check flags from Biome, and a flag shows in `--help`.
3. The work needs one fact: how long each run of each check took. It lives as long as the run.
4. Today's Architecture supports it. Every rule and linter already starts from one file, `engine/src/check.ts`.
5. One flag does it, on the command a developer already runs.

**How a time stays true.** Rules of many files take turns on one thread, so a clock around one rule would also count the others' work. With the flag, pattern and script rules run one after the other, so each time is that rule's own. Agentic rules and linters wait on other programs, so they still run side by side, and their times overlap. A file is parsed once for all its rules, so its parsing belongs to no rule.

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
+ - `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule and linter took, as text or JSON.
 - `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
 - `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
 - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
 - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
 - `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

`--profile-rules` asks for the times. With `--reporter=json` they are the key `profile`, one entry per row, with `rule`, `count`, and `total`, `min`, and `max` in milliseconds.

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
- `bun run test` passes in the root, no slower than before.

## Done when

- `rulebook check --profile-rules` on a project lists each rule and linter that ran, the slowest first.
- `rulebook check --profile-rules --stdin-file-path=<file>` lists the ones a write of that file runs.
- Both print the findings and exit as they do without the flag.

## Revisions

1. The first design.
