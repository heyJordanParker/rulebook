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

**Also causes:** nothing else in the table. Four other places in rulebook read the clock, and each has its own task.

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

- **Work** is processor time. A static rule, a linter, or a step has the work of rulebook's thread in its turn, and of each program it started. A rule that asks a model has only the work of the program it started.
- **A wait** of a linter or a step is time in which its program neither runs nor stands ready to run. A wait of a rule that asks a model is the time its question to the model is open.

A new column, `waited`, says how much of the total was waits. Static rules and linters will run one after the other while the table is on. Rules that ask a model run beside them, and their rows never read the shared thread. So no row holds another's work or loses its own wait.

## User's perspective

- A rule that works for 100 milliseconds shows about 100, at any load.
- A rule that asks Claude or Jev shows how long the model took to answer, and `waited` holds almost all of it. It stands near the top, as today.
- A rule that stands high with nothing under `waited` is slow by its own work. One with a high `waited` is slow by what it waits for.
- A check with the table on can take longer to finish, because its rules and linters no longer run beside each other. A check without it runs as before.

## UX

A developer finds a check slow and runs `rulebook check --profile-rules`:

```text
Rule time (4210ms in all, 3305ms of it waits)
  total    avg    min     max  waited  count  rule
 3350ms  837ms  610ms  1240ms  3300ms      4  names-are-clear
  620ms  620ms  620ms   620ms     5ms      1  bun
  240ms   20ms    9ms    41ms     0ms     12  no-dead-links
```

A faster model helps the first rule, and less work helps `bun`. The numbers are an example.

```diff title="UX.md"
 ## Find a slow check
-Sees: with `--profile-rules`, a table under the findings, the slowest first, with the total, average, shortest, and longest time and the count of each rule, linter, and step.
+Sees: with `--profile-rules`, a table under the findings, the slowest first, with the total, average, shortest, and longest time, how much of the total it waited, and the count of each rule, linter, and step. A time is processor time plus waits, and never holds the queue for a processor.
 Goes to: stays
```

Jordan ordered the unit, and asked for no `waited` column. Without it a developer can't tell a rule to make faster from a model that answers slowly.

## Architecture

```diff
 rulebook check --profile-rules
 └── the profile, one row for each rule, linter, and step
-    ├── reads the clock before and after each
-    └── a rule that waits passes its turn on
+    ├── work of a static rule, a linter, or a step: the thread's `process.threadCpuUsage()`
+    │   before and after its turn, plus `resourceUsage()` of each program it started
+    ├── work of a rule that asks a model: `resourceUsage()` of each program it started
+    ├── waits: one `ps` after another lists the state of every program, while a row is open
+    │   └── time between two looks counts when both find the row waiting: its request to Jev
+    │       is open, or none of its linter's programs and their children runs or is ready to
+    ├── wait of a rule that asks Claude: from each message to the assistant message after it,
+    │   by the times `claude` prints on them
+    ├── takes away the time of a step inside it, which has its own row
+    └── static rules and linters each finish before the next starts
```

**The fault in today's Architecture:** the profile reads the clock, which holds work, waits, and the queue in one number.

1. `ps` gives the state `R` to a program that runs and to one that queues for a processor, on macOS and on Linux. So a look with no `R` is a wait at any load.
2. The first line's total is the sum of the rows. `rulebook: everything else` holds the rest of the check's own processor time.
3. Rules that ask a model keep running beside the others, because ten of them would take ten waits. Their waits overlap, so the sum can be longer than the run.
4. The thread's work to send a question and read its answer stands in the row whose turn it is, or in `rulebook: everything else`, at 0.2 milliseconds an answer.
5. `ps` can't time Claude. On a busy computer one of its threads was ready to run at every look, also while its model answered. So its own messages give the wait. A Claude that was stopped at its timeout shows none.
6. A rule that asks Claude waits for a free place first, because only some sessions run at once. That queue is in no row.
7. A program that a rule starts another way, such as with `Bun.$`, is in no work, because Bun gives no reading for it.
8. A wait shorter than the time between two looks, about 0.2 seconds at a load of 330, shows as none.
9. A program with a thread that is always ready to run shows no wait, and neither does one a rule runs with `Bun.spawnSync`, because the thread that looks stands still.

**What was run:** two tries of each, on a Mac at a load of 227 to 330. [The measurements](measurements.md) hold every number.

- A program that only waited 64.8 seconds showed 64.3 of waits. One that only worked took 64.1 on the clock for 2.4 of work, and showed no wait.
- Static rules of 50 milliseconds each showed 50 beside three rules that ask a model, on one thread.
- One real rule ran on Claude for 41.3 seconds on the clock. It showed 2.4 of work and 35.0 of waits. By `ps` it showed none.

**The five questions**

1. One Precedent, ESLint, with its table. The unit is Jordan's.
2. Yes, with the deviation below.
3. It needs the work and the waits of each row, both read while it runs, and nothing stored.
4. Yes. Every row already opens and closes in one place, the profile.
5. Yes. The one call stays `rulebook check --profile-rules`.

**No check is added.**

**The time a check takes:** a check without the table changes nothing, and starts no `ps`. With the table, each look costs 44 milliseconds of processor time, in no row.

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

No line changes. It delivers "A developer can see how long each check takes."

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
- Designs: [Check times](../check-times/design.md) keeps no history, and neither does this one.
- A Proposal for one list of slow rules across every run leaves this change to the table to this design.

## Overlaps

none

## Verification

- A rule that works for 100 milliseconds shows 100 to 200 and no wait, while other programs keep every processor busy. Today it shows over 400.
- A rule whose program waits for an input the test holds back shows that wait under `waited`, within one look.
- A rule that asks Jev runs beside static rules that work for 600 milliseconds on the same thread, and the test server answers only after they ended. It shows less than 50 of work and its wait under `waited`. Each static rule shows its own work, and no wait.
- The same holds for a rule that asks Claude, with a stand-in that prints messages with their times. One whose stand-in only works shows that work, and no wait.
- A linter program that works for 200 milliseconds shows at least that, and a rule beside it does not.
- The rows add up to the total, in a fresh run and through the server.

## Done when

- The tests above pass, and fail on today's code.
- `bun run test` passes in the root.

## Revisions

4. Claude's wait comes from its messages. The build of revision 3 ran a real rule for 46 seconds, and `ps` found no wait in it.
3. A rule that asks a model never reads the thread it shares with the static rules.
2. Waits count, in the total and in a column of their own.
1. The first design.
