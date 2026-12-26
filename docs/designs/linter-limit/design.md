# A busy Mac never stops a linter that works

## Request

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> <cite>Jordan, 2026-12-26</cite>

"Everything" holds the limit a config's `timeout` sets on a linter. A linter will use up that limit with its own work, never with the time it stands in the queue for a processor.

## Related requests

> I do NOT want to hear any more excuses that "the mac is overloaded".
> <cite>Jordan, 2026-12-26</cite>

Today a write on a busy Mac can go through unchecked, with `it ran past 30 s` as the reason. That reason goes, because the linter finishes.

> At most we should have ONE running process
> <cite>Jordan, 2026-11-03</cite>

A linter that hangs still ends, so none stays behind.

## Problem

An agent writes a file while other programs keep every processor busy. The linter waits for a processor until its limit is over, and rulebook stops it. The write then lands with none of the linter's findings.

### Cause

1. With a limit of 1 second, a program that works for 0.6 seconds was stopped in three of three runs, at a load of about 168.
2. `run` in `engine/src/program.ts` gives the limit to `Bun.spawn` as its `timeout`, and Bun counts that on the clock.

**Root cause:** a linter's limit is clock time, so it counts the work of every other program too.

**Also causes:** the same stop for Stylelint, which runs inside rulebook and has its own timer in the same file.

**Proof:** with the clock limit taken away and the limit below in its place, the same program finished in three of three runs. With the clock limit back, it was stopped again.

**Decided by:** rulebook's orchestrator

## Why

Every write is checked, at any load.

## Goal

none

## Current state

`timeout` is 30 seconds unless a config sets it. It limits each linter run and each rule that asks a model.

## Solution

A linter that is past its limit on the clock is looked at once a second, and stopped at the first of these:

- It worked for its whole `timeout`, in processor time.
- Two looks in a row find it waiting. Then it waits for something other than a processor, as a program that hangs does.
- Ten minutes passed on the clock. The program that asked for the check stops waiting for an answer then, so nobody would read the findings.

A linter that ends before its limit is never looked at, so an ordinary write costs nothing more.

The limit of a rule that asks Claude or Jev stays on the clock. It limits how long a model may take to answer, which is a wait, and no reading of the computer tells a Claude that waits for its model from one that queues.

## User's perspective

- A write on a busy Mac gets its linter's findings. It can take longer than `timeout` on the clock.
- A linter that hangs is stopped about a second later than today.
- A linter that hangs and still keeps a thread ready to run at every look is stopped after ten minutes, where today it is stopped after 30 seconds. No hanging program did that in the trial below.
- A linter that works past its `timeout` is stopped with the same words, `it ran past 30 s`.

## UX

An agent writes `deploy.sh` on a busy Mac, and shellcheck needs 40 seconds on the clock for 1 second of work:

```diff
-shellcheck did not run: it ran past 30 s
+  4  warning  SC2086  Double quote to prevent globbing and word splitting.
```

No section of `UX.md` changes.

## Architecture

```diff
 a write, or `rulebook check`
 └── `run` in `engine/src/program.ts`, for each linter program
-    └── `Bun.spawn` with `timeout`, on the clock
+    ├── the program ends before `timeout` on the clock: its findings, as today
+    └── it does not: one `ps` a second reads its state and processor time, and its children's
+        ├── it worked for `timeout`: stopped
+        ├── two looks in a row find none of them running or ready to run: stopped
        ├── ten minutes on the clock: stopped
+        └── else: it goes on
```

**The fault in today's Architecture:** one clock number stands for the work of a linter and for the queue in front of it.

1. The table of `--profile-rules` already reads `ps` this way, so the reading moves into `engine/src/program.ts`, and both use it. What counts as a wait has one definition.
2. Stylelint runs inside rulebook's server, so past its limit the same look reads the server's own state, without the programs it started. Its work is the processor time of its worker's thread. A server that is busy with another check shows no wait, so a Stylelint that hangs ends once the server is idle for two looks, or after ten minutes.
3. When `ps` fails, the linter is stopped at its limit on the clock, as today.

**What was run:** three runs of each at once, with a limit of 1 second, beside two busy loops for each processor, at a load of about 168.

- A program that works for 0.6 seconds: stopped in all three today, finished in all three with the new limit, after 12.0 to 12.9 seconds on the clock.
- A program that works for 5 seconds: stopped in all six.
- A program that hangs: stopped after 1.0 seconds today, and after 2.1 to 2.2 with the new limit.

A second trial looked 25 times, a second apart, at programs that hang, at a load of about 200. Each was found waiting at its first two looks:

- `sleep`, a Bun program, and a Python program with 8 threads were ready to run at none of the 25 looks.
- A Bun program with 4 more threads was ready at 1 of 25.
- A Bun program that wakes up every 10 milliseconds was ready at 7 of 25.
- A Bun server with nothing to do, as rulebook's is while it waits for Stylelint, was ready at none.

Claude differs from all of these. It was ready to run at each of 37 looks while its model answered, so its limit stays on the clock. The ten minutes end a linter that behaves like it.

**The five questions**

1. One Precedent, ESLint. It has no limit on a check, so the limit is rulebook's own, as today.
2. Yes, with no new deviation.
3. It needs the state and the processor time of one program and its children, read only past the limit, and nothing stored.
4. Yes. Every linter program starts in one function.
5. Yes. The one setting stays `timeout`.

**No check is added.**

**The time a write takes:** nothing is added before the limit. Past it, each look costs about 44 milliseconds of processor time, once a second.

**Decisions:** none. The shared Decision that work is timed in processor seconds is dotfiles'.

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

No line changes. It delivers "A developer can set how long a check may take."

### Precedent

ESLint, unchanged.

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

No call changes. The setting's line in `docs/configuration.md` will say what it counts:

```diff title="docs/configuration.md"
-| `timeout` | How long an agentic rule or a linter run may take, in milliseconds, unless the rule sets its own. 30 000 by default. |
+| `timeout` | How long an agentic rule may take, or a linter run may work, in milliseconds, unless the rule sets its own. A linter that waits for a processor uses none of it, and one that hangs is stopped just past it. 30 000 by default. |
```

### Depends on

cmod, as today, and Bun 1.5, which rulebook carries.

## Related work

- Decisions: [0009](../../architecture/decisions/0009-rulebook-runs-one-process.md) stays. A linter that hangs still ends.
- Designs: [the table of slow checks](../processor-time-table/design.md) gave the definition of a wait that this one uses.

## Overlaps

none

## Verification

- A linter that works for less than its `timeout` returns its findings while other programs keep every processor busy. Today rulebook reports `it ran past` in their place.
- A linter that works for longer than its `timeout` is stopped, with `it ran past`.
- A linter that hangs is stopped, also one with several threads, and so is a Stylelint plugin that never answers.
- A linter that is ready to run at every look and does almost no work is stopped at the last limit. The test sets that limit lower.
- Stylelint returns its findings past its `timeout` on the clock, while other programs keep every processor busy.
- A linter whose child does the work counts that child's work.
- The tests of `--profile-rules` pass unchanged.

## Done when

- The tests above pass, and the first fails on today's code.
- `bun run test` passes in the root.

## Revisions

2. Stylelint uses the same definition of a wait as every linter, and ten minutes on the clock end what no look finds waiting.
1. The first design.
