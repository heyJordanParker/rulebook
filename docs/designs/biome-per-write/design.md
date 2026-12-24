# An agent's write is refused for every Biome error in it, with several folders open

## Request

No post of the Architect asks for this fix. It brings back a Capability rulebook has and Users lost:

> An agent can have its write refused, with the line it broke, before the file changes.
> <cite>Capabilities.md</cite>

## Related requests

> can they be near instant WITHOUT staying runnning?
> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

Biome will be near instant and will not stay running.

> The POINT of our rules is for them to run on edit.
> <cite>Jordan, 2026-12-03</cite>

Every Biome error one file can show will be found on the edit.

> too late for this. loops should be stopped on file edits, not commits
> <cite>Jordan, 2026-12-20, on a check of import loops rulebook would have brought</cite>

> No, this is pointless & has no real precedent & reason in the code. ALl of this here is mental mastrubation.
> <cite>Jordan, 2026-12-20, half an hour later, on the same check, once he read that it would have caught nothing in 90 days</cite>

His last word on that check is a no. So an import loop that a project's own Biome config forbids will be found on the commit, and no longer on the edit.

## Problem

An agent in Dent writes a file with an error Dent's Biome config forbids, and the write goes through. The agent hears of it at the commit, after more work rests on it. On 2026-12-24, 6 of 6 checks in Dent's main folder missed a planted `noExportsInTest` error while one of its worktrees was open. How many real writes passed is unknown, because a missed error leaves no record.

### Cause

Every folder that uses one Biome version shares one Biome language server on the computer. That server misses findings in the folders it holds once a second folder opens in it.

With it taken away: the same check in Dent's main folder, with a Biome server of its own, found the error 18 of 18 times.

With it back: on a copy of Dent, a worktree was checked first and its main folder second, and the main folder missed the error in 1 of 3 checks. In the reverse order the worktree missed it in 1 of 3.

## Why

An agent fixes an error in the write that makes it, when the fix is one line.

## Goal

none

## Current state

rulebook keeps a Biome language server running and asks it about each write. With several folders open, some answers lack errors, or fail with `cancelled because of pending write`. A broken `biome.json` holds the write for 30 s and gives no reason.

## Solution

rulebook will start the project's own Biome for each write, on a copy of the pending text beside the configs that apply to it. It will read what Biome's own command reads for one file, and it will end with its answer.

## User's perspective

- An agent will hear of every Biome error one file can show, in every folder, whatever else is open.
- An agent will hear why a broken `biome.json` can't be read, at once.
- A developer will have no Biome process left running by rulebook.
- What goes away: a Biome rule that has to read the whole project will no longer answer on a write. Of the rules Dent turns on, that is `noImportCycles`. It was refused 4 times on a write in Dent's whole record, and the commit still refuses it.

## UX

An agent in Dent's main folder adds an export to a test file while a builder writes in a worktree. The write is refused with `biome/suspicious/noExportsInTest` and its line, as it is when only one folder is open.

rulebook has no UX.md, and no screen changes.

## Architecture

```text
an agent's write
  -> rulebook's server
       copies the pending text, the Biome configs, their plugins,
       the ignore files, and each package.json to a temporary folder
         -> starts the project's own  biome check  there
         <- its findings, and it ends
       deletes the temporary folder
  <- refused, with each line
```

1. It copies ESLint's way of asking a program about one text, and the shape rulebook already has for Pint, which also reads only files on disk.
2. The Module's Precedent still holds.
3. The work needs the pending text, the configs that apply to it, and one answer. Nothing is stored.
4. Today's Architecture supports it. The language-server code that only Biome used goes: its restarts, and the question whether a file is ignored.
5. No call changes.

**The time a write waits:** Biome's part takes 67 ms at the median, 156 ms at the 95th percentile, and 531 ms at most, over 152 files in Dent's folders at a load of 30 to 50. Today's part takes about 255 ms.

**The Decision it adds**, 0027, Biome starts for each write:

> rulebook copies the pending text into a temporary folder, with the Biome configs, plugins, ignore files, and `package.json` files that apply to it, and starts the project's own `biome check` there. Every folder that uses one Biome version shares one Biome language server on the computer, and that server misses findings once a second folder opens in it. A start answers 152 of 152 files of a large project with the findings of a whole check, in 67 ms at the median, and leaves no process running, as Decision 0009 asks.
>
> Rejected: Biome's language server, which misses findings and stays running; Biome built into rulebook as a library, which brings a second version beside the project's own; and Biome's project domain on a write, such as `noImportCycles`, which reads every file of the project and took 341 to 926 ms. Those rules run in `rulebook check` and on a commit.

Decision 0003 keeps its text for oxlint and `tsc`, and loses its lines on Biome.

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
 - A developer can see how long each check takes. (not built)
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

No line changes. The first refusal line holds again for Biome.

### Precedent

ESLint, with the deviations its Precedent.md lists. None is added.

### API

```diff
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
 - `rulebook check`: the findings of files, a commit, or text on stdin, as text or JSON.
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

- [One process](../../architecture/decisions/0009-rulebook-runs-one-process.md) asks for at most one running process. This design ends Biome's share. oxlint and `tsc` still run beside the server, and their own design ends that.

## Overlaps

none

## Plan

1. Start Biome for each write, and delete the code only its server used. The agent then hears of every error.
2. The docs, the changelog, and the Decisions.

## Verification

- `bun test tests/serve.test.ts -t worktree` in `engine/` checks a project and its worktree in turn and at once, and finds the error each time with no Biome left running. It fails on today's code.
- On a copy of Dent with an error planted in each of 152 files, a write check of each file in Dent's main folder and its `speed` worktree gives the findings of one whole `biome check`.
- `bun run test` passes in the root, no slower than before.

## Done when

- A write that adds an error one file can show is refused in a project and in its worktree, checked in either order: `bun test tests/serve.test.ts -t worktree`.
- No Biome process stays after a write: the same test.
- Each Biome check of a write in Dent takes under 350 ms at the 95th percentile.

## Revisions

1. The first design.
