# rulebook states its speed as work of the processor

## Request

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> <cite>Jordan, 2026-12-26</cite>

Every speed rulebook states about itself counts the work of the processor. Three places still state clock time: a table and two sentences in `docs/how-it-works.md`, a guideline in `CONTRIBUTING.md`, and one line of `rulebook doctor`.

> I do NOT want to hear any more excuses that "the mac is overloaded".
> <cite>Jordan, 2026-12-26</cite>

The table says it was measured at a load of 19 to 33. The new one holds at any load, and says how to repeat it.

## Related requests

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18</cite>

That limit is on a check with its linters. This design changes what rulebook says about its own part of it.

## Problem

An agent changes rulebook and wants to know whether it got slower. It reads that a check takes 1.1 ms and a hook 10 ms, measures again on a Mac at another load, and gets another number. So it can't tell its change from the load.

### Cause

1. The documents state medians of the clock at one load, and no command that measures them.
2. The numbers were written down once, when the Rust program came. `rulebook doctor` got its line then too. Nothing in rulebook counted work at the time.

**Root cause:** rulebook states its speed as what one person once measured by the clock, and not as a limit a command can check.

**Also causes:** nothing else. The other clock times in rulebook each had their own cause, and are fixed.

**Proof:** `--profile-rules` leaves out the time a check queues for a processor. Four rounds of the same checks, at loads of 59 to 76, each had their medians under the new limits. Two rounds of 100 hooks took 1.6 and 3.1 seconds on the clock, and 0.68 and 0.66 of the processor. In seven projects the median of 15 checks was 0.56 to 1.64 ms.

**Decided by:** rulebook's orchestrator

## Why

An agent that sees a slower number knows that its change made it slower.

## Goal

none

## Current state

- `docs/how-it-works.md` holds a table of five checks in a fresh process and through the server, by the clock, and says that a hook answers in about 10 ms and that a check of one file took 18.
- `CONTRIBUTING.md` says that a hook answers in about 10 ms.
- `rulebook doctor` prints `the engine answered in 12 ms`. The number is mostly how long the computer made it wait.
- `rulebook check --profile-rules` already prints the work of any check.

## Solution

- `docs/how-it-works.md` states three limits of work, for the engine and for the `rulebook hook` program, and what the first check of a project adds. Beside them stand the two commands that measure them, and what the limits leave out: the rows of linters and models. The column of the fresh process goes, because nobody can choose that way.
- `CONTRIBUTING.md` states the same limits, and links the commands.
- `rulebook doctor` gives the work the processor did for the engine's answer, in place of the time on the clock.

A limit stands in place of a median, because work this small changes by half from one round to the next, also on the same computer. The median of a new file's check was 0.17 to 0.53 ms in four rounds. A limit of 2 ms holds in each.

## User's perspective

- A developer who measures a check or a hook gets a number they can hold against the documents, and knows which rows to leave out.
- A developer who runs `rulebook doctor` still sees that the engine answers, and a number that a busy computer no longer raises.

## UX

```diff
 ✓ rulebook 0.20.0 at /Users/you/.local/bin/rulebook
-✓ the engine answered in 12 ms
+✓ the engine answered with 12 ms of work
 ✓ 44 rules are on in this project
```

In `docs/how-it-works.md`:

| What works | Work of the processor |
| --- | --- |
| The engine, for a file, a reply, or a command | under 2 ms |
| The engine, for a CLAUDE.md | under 5 ms |
| The `rulebook hook` program, which a harness starts for each call. The Claude Code mod asks the engine without it | under 10 ms |

Under the table stand the commands. `--profile-rules` measures the engine, and a hundred hooks in one `time` measure the program. Then comes what the first check of a project takes on top: under 300 ms in most projects, and 2.5 seconds in one with 62,000 files.

`UX.md` says doctor shows a line per part with a check mark or a cross, and names no time, so no section changes.

## Architecture

```diff
 cli/src/commands/doctor.rs
-├── starts a clock
 └── asks the engine for the rules
-    └── prints how long the answer took
+    └── prints the work the answer holds
 engine/src/questions.ts
 └── the `rules` question
+    └── with `profile-rules`, adds `work`, counted by the profiler that `check` uses
```

**The fault in today's Architecture:** a number in a document has nothing that checks it, so it is wrong as soon as the code or the computer changes.

**The five questions**

1. One Precedent, ESLint. Its `--stats` counts the time of a rule, and its documents state no speed.
2. Yes, with no new deviation.
3. It needs the work of one more question, which the profiler already counts.
4. Yes. The profiler counts the engine, and the shell counts a program.
5. Yes. Nothing has to be set.

**No check is added.**

**The time a check takes:** nothing is added. Only `rulebook doctor` asks for the work.

**Decisions:** none.

## rulebook, `cli` and `docs`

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

No line changes.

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

No call changes.

### Depends on

cmod, as today.

## Related work

- Decisions: [0009](../../architecture/decisions/0009-rulebook-runs-one-process.md) stays.

## Overlaps

none

## Verification

- `rulebook doctor` prints the work the engine's answer took, above zero.
- 100 hooks work for less than 10 ms each, in several rounds.
- 61 checks of a new file, a CLAUDE.md, a reply, and an existing file each have a median under their limit, in several rounds at different loads.

## Done when

- A test reads doctor's line, and fails on today's code.
- No speed in `docs/`, `CONTRIBUTING.md`, or `rulebook doctor` is a clock time, and each stands beside the command that measures it.
- `bun run test` passes in the root.

## Revisions

1. The first design.
2. The hook's own program has a limit and a command, the page says that a linter's row is not in the limits, and doctor keeps its number, as work of the processor.
