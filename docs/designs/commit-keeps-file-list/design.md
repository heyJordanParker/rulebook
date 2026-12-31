# A commit keeps the list of files Bun knows

## Request

The Architect has not posted about this. I filed it from rulebook's daily review, problem 3:

> I timed three new files in Dent: the first worked 1,225 ms in `bun`, the next two 200 and 219.

## Related requests

> under 350ms
> <cite>Architect, 2026-12-18</cite>

> At most we should have ONE running process
> <cite>Architect, 2026-11-03</cite>

This design adds no process and nothing that stays loaded.

## Problem

An agent in Dent commits, then writes a new TypeScript file. That write works 1,225 ms in `bun` before the agent may go on. The next new files work 200 and 219 ms.

## Why

Agents commit after every thread, so every first new file after a commit waits over a second, and the 350 ms target is broken once per commit.

## Goal

Every write in Dent is checked in under 350 ms of processor time.

## Current state

The engine keeps a list of the files Bun knows. It lists the whole project again, the slow check, when the list is older than an install or than git's HEAD log.

## Root cause

`stampOf` in `engine/src/known-types.ts` stamps the list with the time git's HEAD log last changed. Git writes that log at each commit, pull, switch, and rebase. A pull, a switch, or a rebase puts files on disk that no checked write brought, so the list is stale then. A commit only records files that are already on disk, so it changes nothing the list holds, and still marks it stale.

The decision behind it: Decision 0031 took the HEAD log as the sign that files changed, and every entry of that log counts, a commit's too.

## Solution

The stamp reads the HEAD log's newest entry that is not a commit, so a commit keeps the list, and a pull, switch, rebase, reset, or merge stales it as today.

## Ways

- The first new file after a commit is checked under 350 ms
  - CURRENT: no. A: yes. B: yes.
- A file a pull brings is known before the next write
  - CURRENT: yes. A: yes. B: no.
- One running process, nothing loaded between writes
  - CURRENT: yes. A: yes. B: yes.

A skips commit entries in the HEAD log. B drops the HEAD log from the stamp, and learns of new files only from installs and checked writes, so a file a pull brings is missed until the next install. I pick A.

## User's perspective

An agent in Dent writes a new file after a commit, and its check answers as fast as any other write.

## UX

Nothing the agent reads changes. In `rulebook check --profile-rules`, the `bun` row of the first new file after a commit goes from 1,225 ms to about the 200 ms of the next ones.

## Architecture

Only `stampOf` in `engine/src/known-types.ts` changes. In place of the HEAD log's time, it takes the byte length of the log up to its newest line whose action is not `commit`, `commit (amend)`, or `commit (initial)`. A `commit (merge)` still counts, because a merge with conflicts puts files on disk before that entry. The engine reads the log's last 64 KB, and the whole log only when no other entry stands in them.

No check, data, file, call, or Decision is added or moved. Decision 0031 gains one sentence: a commit keeps the list.

### Breadboard

None.

## rulebook, `.`

### Capabilities

No line changes. This one gets faster: "A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install."

- An agent can read every rule that covers a file before it writes that file.
- An agent can have its write refused, with the line it broke, before the file changes.
- An agent can hear which other files its PHP# write breaks.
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
- A rule author can read in a rule what a text draws on the Board, as cmod reads it.
- A rule author can check another tool's calls as a message of their own.
- A rule author can turn a rule on for only the agents that hold a role.
- A rule author can name what a rule found in its message and its fix.
- A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
- A mod author can set which rules check each session.
- A mod author can read the rules that check a session.
- A mod author can have rules check the messages their mod sends.
- A mod author can read the results of a `/rulebook` run, and hear when they change.
### Precedent

ESLint, with the deviations in `Precedent.md`, unchanged.

### API

No call changes.

- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, `references`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.
### Depends on

- [cmod](https://github.com/heyJordanParker/cmod): the mod runtime, the Board's writes, and `parseShell`, all from `@cmodjs/core`.

## Related work

Decisions: `docs/architecture/decisions/0031-a-write-checks-its-file-alone.md`, which this design keeps and adds one sentence to.
Designs: the PHP# rewrite of rulebook replaces this engine. This fix serves users of the current program until it ships.
Other projects: none. The measurement runs in a copy of Dent, and Dent is not changed.

## Overlaps

None.

## Verification

- `bun run test engine/tests/bun.test.ts`: after a commit a new file is checked alone, and after a pull that adds a file, a switch, and a merge the project is listed again.
- In a copy of Dent: commit, then write a new TypeScript file, with `rulebook check --profile-rules`, and compare its findings with a check of the whole project.

## Done when

- The first new TypeScript file after a commit in Dent works under 350 ms of processor time, in `rulebook check --profile-rules`.
- Its findings are the same as a check of the whole project.

## Revisions

- Rev 1: first revision.
