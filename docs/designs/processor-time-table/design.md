# A slow check shows its work and its waits, and never the busy computer

## Request

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> <cite>Jordan, 2026-12-26</cite>

"Everything" holds the table of `rulebook check --profile-rules`. Every time in it will be the check's work in processor time, plus the time it waited for something other than a processor. That is how every project counts a second now. The time a check stood in the queue for a processor goes.

## Related requests

> I do NOT want to hear any more excuses that 'the mac is overloaded'
> <cite>Jordan, 2026-12-26</cite>

The table will give the same answer at any load, so a slow rule is a slow rule.

## Problem

A developer runs `rulebook check --profile-rules` to find the rule to make faster. On a busy computer the table adds the wait for a processor to each rule, so a fast rule can stand at the top.

### Cause

1. A loop of 75 milliseconds of work took 2,062 to 2,837 milliseconds on the clock, at a load of about 270. The table reads the same clock.
2. The table reads `performance.now()` before and after each rule, as ESLint's own rule timing does.

**Root cause:** the table times a check by the clock, in `engine/src/profile.ts`.

**Also causes:** nothing else in the table. Four other places in rulebook read the clock, each by a decision of its own, and each has its own task.

**Proof:** in one run, 50 milliseconds of work in a thread read 50.4 and 50.1 by the thread's processor time, and 2,011 and 1,540 by the clock.

**Decided by:** rulebook's orchestrator

## Why

A developer makes the right rule faster on the first try.

## Goal

none

## Current state

The table shows clock time. Rules take turns on one thread, but a rule that waits for a program lets the next one start, so their times can overlap.

## Solution

Each time in the table will be the work of a check plus its waits:

- **Work** is the processor time of the rule's own thread and of each program it started.
- **A wait** is time in which neither runs nor stands ready to run, such as while a model answers.

A new column, `waited`, says how much of the total was waits. Static rules and linters will run one after the other while the table is on, so no row holds another's work.

## User's perspective

- A rule that works for 100 milliseconds shows about 100, at any load.
- A linter shows the work and the waits of its own program.
- A rule that asks Claude or Jev shows how long the model took to answer, and `waited` holds almost all of it. It stands near the top, as today.
- A rule that stands high with nothing under `waited` is slow by its own work. One with a high `waited` is slow by what it waits for.
- A check with the table on can take longer to finish, because its rules and linters no longer run beside each other. A check without it runs as before.
- The columns and JSON fields of today keep their names and their order.

## UX

A developer finds a check slow and runs `rulebook check --profile-rules`:

```text
Rule time (4210ms in all, 3305ms of it waits)
  total    avg    min     max  waited  count  rule
 3350ms  837ms  610ms  1240ms  3300ms      4  names-are-clear
  620ms  620ms  620ms   620ms     5ms      1  bun
  240ms   20ms    9ms    41ms     0ms     12  no-dead-links
```

The first rule waits for its model, so a faster model helps it. `bun` works, so less work helps it. No row says anything about the computer. The numbers are an example.

```diff title="UX.md"
 ## Find a slow check
-Sees: with `--profile-rules`, a table under the findings, the slowest first, with the total, average, shortest, and longest time and the count of each rule, linter, and step.
+Sees: with `--profile-rules`, a table under the findings, the slowest first, with the total, average, shortest, and longest time, how much of the total it waited, and the count of each rule, linter, and step. A time is processor time plus waits, and never holds the queue for a processor.
 Goes to: stays
```

Jordan ordered the unit. He asked for no `waited` column. Without it a developer can't tell a rule to make faster from a model that answers slowly. Jarvis reviews this project's timing fixes at Jordan's order.

## Architecture

```diff
 rulebook check --profile-rules
 └── the profile, one row for each rule, linter, and step
-    ├── reads the clock before and after each
-    └── a rule that waits passes its turn on
+    ├── work: the thread's `process.threadCpuUsage()` before and after each,
+    │   plus `resourceUsage()` of each program it started with `Bun.spawn` or `Bun.spawnSync`
+    ├── waits: one `ps` after another lists the state of every program, while a row is open
+    │   └── time between two looks counts when the row's thread did no work in it,
+    │       and none of its programs, or their children, is running or ready to run
+    ├── takes away the time of a step inside it, which has its own row
+    └── static rules and linters each finish before the next starts
```

**The fault in today's Architecture:** the profile reads the clock, which holds work, waits, and the queue in one number.

1. `ps` gives the state `R` to a program that runs and to one that queues for a processor, on macOS and on Linux. So a look with no `R` is a wait at any load.
2. The first line's total is the sum of the rows. `rulebook: everything else` holds the rest of the check's own processor time.
3. A rule that asks a model keeps running beside the others, because a check with ten of them would take ten waits. Their waits can overlap, so the sum can be longer than the run.
4. A program that a rule starts another way, such as with `Bun.$`, is in no work, because Bun gives no reading for it.
5. A wait shorter than the time between two looks shows as none. A look took 160 to 250 milliseconds at a load of 330.

**What was run:** three programs at once, twice, on a Mac at a load of 270 to 330:

- One only waited for its input, for 64.8 and 49.0 seconds. It showed 64.3 and 48.8 of waits.
- One only worked. It took 64.1 and 48.8 seconds on the clock for 2.4 of processor time, and showed 0 of waits.
- A shell whose child only worked showed 0 of waits as well.

**The five questions**

1. One Precedent, ESLint, with its table. The unit is Jordan's.
2. Yes, with the deviation below.
3. It needs the work and the waits of each row, both read while it runs, and nothing stored.
4. Yes. Every row already opens and closes in one place, the profile.
5. Yes. The one call stays `rulebook check --profile-rules`.

**No check is added:** nothing refuses an agent anything.

**The time a check takes:** a check without the table changes nothing, and starts no `ps`. A check with the table waits for its rules and linters one by one, and each look costs 44 milliseconds of processor time, in no row.

**Decisions:** none. The shared Decision that work is timed in processor seconds plus waits is dotfiles'.

## rulebook, `engine/src`

### Capabilities

```diff
 - An agent can read every rule that covers a file before it writes that file.
 - An agent can have its write refused, with the line it broke, before the file changes.
 - An agent can have its final reply refused, so it writes the reply again.
 - An agent can have a shell command, a tool call, or a Board post refused before it runs.
 - An agent can have its write or commit refused when the rule file it holds has a syntax error.
 - An agent can have its write refused in a file no agent may write.
 - An agent can have the end of its turn refused until it runs the command its last edit calls for.
 - An agent can write a rule from the steps rulebook brings.
 - A person can answer whether an agent's call may run.
 - A developer can have a commit refused for an error the commit adds.
 - A developer can check a whole project, or only the files they name.
 - A developer can check a text or a shell command before anything is written or run.
 - A developer can see the results of a check beside the session.
 - A developer can start with a ready set of rules.
 - A developer can find the links, paths, scripts, and imports in a Prompt that no longer exist.
 - A developer can find the instructions that only a reading agent enforces.
 - A developer can add a rule to a project before its old mistakes are fixed.
 - A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
 - A developer can run a project's own linter for CSS, PHP, Python, Lua, and shell through the same check as its rules.
 - A developer can choose the program that runs a linter.
 - A developer can fail a pull request that weakens a rule without a reason.
 - A developer can have every pull request checked.
 - A developer can let one refused call through once.
 - A developer can see how often each rule fired.
 - A developer can read each call a rule refused, asked about, or warned on.
 - A developer can see which rules are on in each folder.
 - A developer can see how long each check takes.
 - A developer can keep a slow rule out of an agent's writes.
 - A developer can set how long a check may take.
 - A developer can ban comments that switch a rule off.
 - A developer can use the same rules in every agent harness rulebook hooks.
 - A developer can install rulebook.
 - A developer can set rulebook up in a project.
 - A developer can find out what is wrong with their setup.
 - A developer can remove rulebook from a project.
 - A developer can turn every check off for one session.
 - A developer can read the results of a check in a program of their own.
 - A rule author can write a rule as a pattern, a script, or a check an agent runs.
 - A rule author can have Jev check a rule in place of Claude.
 - A rule author can check any file, in any language.
 - A rule author can compare a file with what it held before the write.
 - A rule author can choose whether a rule refuses a write or only warns.
 - A rule author can see what a new rule would refuse before it refuses anything.
 - A rule author can choose what happens to a call when a rule fails to run.
 - A rule author can turn a rule on for one folder, one project, or every project.
 - A rule author can build a config on other configs.
 - A rule author can check another tool's calls as a message of their own.
 - A rule author can turn a rule on for only the agents that hold a role.
 - A rule author can name what a rule found in its message and its fix.
 - A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
 - A mod author can set which rules check each session.
 - A mod author can read the rules that check a session.
 - A mod author can have rules check the messages their mod sends.
 - A mod author can read the results of a `/rulebook` run, and hear when they change.
```

No line changes. The one it delivers is "A developer can see how long each check takes."

### Precedent

ESLint. Its Precedent.md gains one line:

```diff
+- Deviation: the table of slow rules shows processor time and waits, where ESLint reads the clock <- A developer can see how long each check takes.
```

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

No call changes. `rulebook check --profile-rules --reporter=json` keeps its fields, now in milliseconds of work plus waits. The profile and each of its rows gain `waited`, in milliseconds.

### Depends on

cmod, as today, and Bun 1.5, which rulebook carries.

## Related work

- Decisions: [0009](../../architecture/decisions/0009-rulebook-runs-one-process.md) stays. The looks run only while the table is on.
- Other projects: dotfiles gives every project the one way to count a second, work plus waits. This design follows it.
- Designs: [Check times](../check-times/design.md) keeps no history of these times, and this one keeps none either.
- A Proposal for one list of slow rules across every run holds this same change to the table. Whichever is built first, the other finds it done.

## Overlaps

none

## Verification

- A rule that works for 100 milliseconds shows 100 to 200 and no wait, while other programs keep every processor busy. Today it shows over 400.
- A rule whose program waits for an input the test holds back shows that wait under `waited`, within one look.
- A rule that asks Jev, from a test server that answers late, stands above a rule that only works for less time.
- A linter program that works for 200 milliseconds shows at least that, and a rule beside it does not.
- The rows add up to the total, in a fresh run and through the server.

## Done when

- The tests above pass, and fail on today's code.
- `bun run test` passes in the root.

## Revisions

2. Waits count, in the total and in a column of their own. Revision 1 showed work only, so a rule that waits for a model fell to the bottom of the table, and the Capability was lost for it.
1. The first design.
