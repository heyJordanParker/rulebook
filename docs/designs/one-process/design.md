# At most one rulebook process stays running, however many projects are open

## Request

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03, on oxlint, Biome, and `tsc`</cite>

Yes, with Bun 1.5. Each will start for a write and end with its answer.

> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

rulebook's server is that one process, also after an update.

> hmm, the most recent bun 1.5 added some of this (I think ALL of this) natively
> <cite>Jordan, 2026-12-24</cite>

It did. Bun 1.5, of 2026-12-18, holds a port of TypeScript 7.1's checker and a linter that reads oxlint's config. One call of `bun lint` does the work of both on text that isn't saved yet. rulebook is built with Bun, so its own program holds them.

> also make sure this tracks from first principles & is what we'd build from scratch
> we don't want to patch this.
> <cite>Jordan, 2026-12-24</cite>

A check needs the text of the write, the project's files on disk, and a checker. The checker now sits in the program that runs anyway. So nothing is kept, and the part that kept two linters running goes.

## Related requests

> why are we we watchign FILES instead of AGENT WRITES?
> <cite>Jordan, 2026-11-04</cite>

No linter watches files any more, and every check still runs on the write.

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18, on Dent's checker</cite>

At least as many of Dent's passing writes finish within 350 ms as today.

## Problem

A developer runs many agents, and rulebook adds processes with every project they write in. Its server keeps one `tsc` and one oxlint running for each project folder, worktrees included. With five folders open they held 2.7 GB. After an update a second server joins, because each version of rulebook starts its own.

## Why

A developer sees one rulebook process on their computer, whatever their agents do, and gets the memory back.

## Goal

none

## Current state

A kept `tsc` watches the disk and can answer from an old copy of another file. When a trial changed a file and checked its importer at once, 15 of 30 answers were wrong.

## Solution

rulebook's own Bun checks types and oxlint's rules, started for each write as Biome is. A newer rulebook takes the place of an older one.

## User's perspective

- Between writes rulebook holds only its server, about 280 MB.
- An agent's first TypeScript write in a project waits 2 to 3 s in Dent, in place of 3 to 6 s.
- No answer comes from an old copy of a file.
- The usual write waits about as long as today. A write with a type error waits about a second longer in Dent, because the error is confirmed first.
- Types are checked as TypeScript 7.1 does, also where a project installed 7.0. A commit still runs the project's own `tsc` and oxlint.

## UX

Three agents each write a TypeScript file in a project of their own. The process list shows one rulebook server after the writes. rulebook has no UX.md.

## Architecture

```text
rulebook's server, one per computer
  main thread
    + ends when a newer rulebook starts
  worker thread per project                 (as today)
    a write -> its rules, in the worker     (as today)
            -> Biome: starts, and ends      (as today)
            + bun lint: starts, and ends    <- types and oxlint's rules
- tsc --lsp per folder                      <- stayed running
- oxlint --lsp per folder                   <- stayed running
- engine/src/lsp.ts                         <- kept them, and spoke to them
- a server per version of rulebook
```

**The run.** The server starts its own program as Bun, with the pending text on standard input: `bun lint --stdin --type-aware --type-check`. In a project with an oxlint config, that one run gives the config's findings, its plugins' included, and the type errors.

**A project with `tsc` and no oxlint** gets two steps, because loading all 3,694 files Dent's config covers takes most of the time. The first run loads the file, what it imports, and the project's `.d.ts` files, about 950 files. When it finds nothing, the write passes. When it finds an error, a second run loads the whole project, and only its answer counts.

**A project Bun can't check** still gets its answer. When a config holds a rule Bun doesn't have, or the project is on a TypeScript older than 7, the project's own linter starts for the write and ends.

**One server.** Its socket and lock lose the version from their names. A newer program ends the running server and takes its place. An older one asks the newer server, which keeps answering the questions of earlier releases. An engine named by `RULEBOOK_ENGINE` keeps a server of its own, for tests.

1. It copies ESLint: a check is a run that ends, and the checker comes with the tool that runs it.
2. The Precedent holds, with one deviation, below.
3. The work needs the pending text and the project on disk. Nothing is stored, and nothing is kept in memory between writes.
4. Today's Architecture works around slow starts with kept servers. They go.
5. No call changes.

**The time a write waits.** The whole check of 40 Dent files, every rule and linter on, both ways in turn, at a load of about 130 on 12 cores:

| A write that | today, median | new, median | today, within 350 ms | new, within 350 ms |
| --- | --- | --- | --- | --- |
| passes, first 20 files | 553 ms | 438 ms | 6 | 9 |
| passes, other 20 files | 379 ms | 256 ms | 8 | 13 |
| holds a type error, first 20 | 325 ms | 1,285 ms | 12 | 0 |
| holds a type error, other 20 | 219 ms | 1,073 ms | 16 | 0 |

Each file's passing write came first, which costs the kept `tsc` more than a repeated one. So the table shows that passing writes get no slower, and not that all get faster. `tsc` refused 386 writes in the six days since 2026-12-19, and agents write about 4,300 times a day.

**The answers.** All 80 were the same, and so were 72 more with the whole project loaded. Loading only the imports gave false errors in 2 of 18 other files, which is why the second run exists.

It could also miss an error that only a file nobody imports causes. With five stricter options on, the whole project's check found 189 errors in 150 files, and the first run found all 189. The commit's check loads the whole project, so it would catch one.

On rulebook, anyhost, and totalrecall, oxlint and `bun lint` gave the same 319 findings. On cmod, Bun ran its plugin and its rules that need types.

**What it costs:** a first run uses 0.3 s of processor time and 137 MB while it runs, and a second one 0.75 s and 270 MB.

**The Decision it adds**, `0029-linters-start-for-each-write.md`, which replaces 0003 and deletes its file:

> Each linter starts for a write and ends with its answer, because one process may stay running (Decision 0009). rulebook's own Bun checks types and oxlint's rules, since version 1.5 holds both. It first loads only the file and its imports, and confirms an error with the whole project, because loading a large project takes most of a check.
>
> `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s. Stylelint runs under rulebook's own Bun.
>
> Rejected: a kept `tsc` for each folder, whose number grows with the projects and which answers from old copies of files. Rejected: TypeScript built from its source into the server, which rulebook would have to rebuild for every TypeScript release.

Decision 0009 loses `(not built)` and its sentence on today's language servers, and gains that a newer server replaces an older one.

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
 - A developer can analyze how long past checks took. (not built)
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

No line changes.

### Precedent

ESLint, with the deviations its Precedent.md lists, and one more:

```diff
+- Deviation: a write's types are checked by rulebook's own Bun, and a commit's by the project's TypeScript <- A developer can run a project's own linters through the same check as its rules.
```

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

cmod, as today. rulebook is built with Bun 1.5 in place of 1.4.

## Related work

- [One process](../../architecture/decisions/0009-rulebook-runs-one-process.md) is the Decision this builds.
- [Biome starts for each write](../../architecture/decisions/0027-biome-starts-for-each-write.md) has the same shape.

## Overlaps

cmod keeps one copy among its sessions. rulebook owns that one runs on the computer, because its program also starts it without cmod.

## Plan

1. rulebook is built with Bun 1.5. The 75 engine tests I ran on it pass.
2. `bun lint` checks each write, and the kept linters and their code go. One process per version is then left.
3. One server per computer, also across versions.

## Verification

- `bun test tests/serve.test.ts -t process` in `engine/` writes a TypeScript file in three projects and finds no process the server started. It fails today.
- `bun test tests/serve.test.ts -t importer` changes a file and checks its importer at once, 30 times, and gets the right answer each time. It fails today.
- A test checks a file whose types another file declares without being imported. The write passes.
- A test plants an oxlint error, a plugin's error, and a type error in one write. All three come back.
- Two versions of the program each ask a question, in both orders, and one server is left, the newer one.

## Done when

- With three projects open and a TypeScript file written in each, one rulebook process runs after the writes: the first check above.
- In a paired run of whole checks in Dent, at least as many passing writes finish within 350 ms as today, and every answer is the same.

## Revisions

4. Bun 1.5's own checker and linter start for each write, because Jordan pointed to them. Revision 3 put TypeScript, built by us, into the server.
3. The usual write was measured.
2. One server runs across rulebook's versions, and only a write loads a project.
1. The first design.
