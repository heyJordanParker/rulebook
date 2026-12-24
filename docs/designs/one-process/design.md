# At most one rulebook process stays running, however many projects are open

## Request

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03, on oxlint, Biome, and `tsc`</cite>

- **Biome can,** and it already starts for each write and ends.
- **oxlint can't in every project.** A start took 41 to 157 ms on a file of rulebook, and 235 to 812 ms on a file of cmod, whose config loads a plugin.
- **`tsc` can't.** A start took 2.6 to 4 s on a Dent file, because it first reads the project.

> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

rulebook's server will be that one process, also after an update, and the linters that can't start fast will run inside it.

## Related requests

> okay, topic 5 is fine
> <cite>Jordan, 2026-11-03, on one server per computer with one worker thread per project, which stay</cite>

> The POINT of our rules is for them to run on edit.
> <cite>Jordan, 2026-12-03</cite>

No check moves from the write to the commit.

> why are we we watchign FILES instead of AGENT WRITES? Agent writes/creates are where all the action happens, why are we spending our time watching FILES. Seems wasteful & slow.
> <cite>Jordan, 2026-11-04</cite>

`tsc` will stop watching the disk. Only a write makes the server load a project or look at its files.

> worth the complexity?
> <cite>Jordan, 2026-12-03, on keeping one oxlint running per project to save 45 ms on an edit</cite>

In cmod it saves up to 812 ms.

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18, on Dent's checker</cite>

In Dent, 37 of 39 whole checks finished within 350 ms, today's way and the new way.

## Problem

A developer runs many agents, and rulebook adds processes with every project they write in. Its server keeps one `tsc` and one oxlint running for each project folder, worktrees included. After an update a second server joins, because each version of rulebook starts its own.

## Why

A developer sees one rulebook process on their computer, whatever their agents do.

## Goal

none

## Current state

`tsc` watches the disk itself and can answer from an old copy of another file. When a trial changed a file and checked its importer at once, 15 of 30 answers were wrong.

## Solution

rulebook's server will load TypeScript's own language server as a library, and the project's oxlint in a worker thread. A newer rulebook will take the place of an older one.

## User's perspective

- An agent will no longer be refused, or let through, because of an old copy of another file.
- An agent will wait about 20 ms longer for the usual TypeScript write.
- An agent's first TypeScript write in a project will still wait for the project to load, 2 to 4 s in Dent.
- Memory will still grow with each project folder. Between writes rulebook will hold about a fifth less than today.
- A project that moves to a TypeScript newer than rulebook's last release will wait for a start on each write until rulebook's next release.

## UX

Three agents each write a TypeScript file in a project of their own, and the process list shows one rulebook server. rulebook has no UX.md.

## Architecture

```text
rulebook's server, one per computer
  main thread
    + holds the project's oxlint in one worker thread
    + ends when a newer rulebook starts
  worker thread per project                          (as today)
    + one TypeScript session, in the library of the project's version
    a write -> TypeScript, and beside it the look for changed files
            -> the oxlint thread
            -> Biome: started, and it ends
- tsc --lsp per folder
- oxlint --lsp per folder
- a server per version of rulebook
```

**TypeScript.** The libraries are 7.0.2 and 7.1.2 today. Each is TypeScript's own Go source built with `-buildmode=c-shared`, and one Go file of ours, which opens a session on a socket and lists the changed files it read. `engine/src/lsp.ts` will speak to it as to a started `tsc` today.

**oxlint.** Its language server talks over standard input and output, which a process has once. So a write in a project on another version restarts the thread, which took 22 to 27 ms once both had been loaded.

**One server.** Its socket and lock lose the version from their names. A newer program ends the running server and takes its place, and an older one asks the newer server, which keeps answering the questions of earlier releases. An engine named by `RULEBOOK_ENGINE` keeps a server of its own, for tests.

1. It copies ESLint, which runs its parser and plugins in its own process.
2. The Precedent holds, with one deviation more, below.
3. The work needs the pending text, the project on disk, and the version it installed. Nothing new is stored.
4. Today's Architecture supports it, and its workers stay.
5. No call changes.

**The time a write waits.** 39 Dent files were each checked with every rule and linter Dent turns on, which has no oxlint, today's way and the new way in turn, at a load of about 70.

| Whole check of a write | median | 95th percentile | within 350 ms |
| --- | --- | --- | --- |
| today | 128 ms | 515 ms | 37 of 39 |
| new | 159 ms | 479 ms | 37 of 39 |

All 39 answers were the same. `tsc` alone takes that long on its slowest files, today too. In the server, oxlint takes 3 to 10 ms.

**The memory it holds.** After 30 s with no check the server gives back what TypeScript no longer uses.

| Folders open | today | new, after the writes | new, between writes |
| --- | --- | --- | --- |
| rulebook, cmod, Dent | 1,144 MB | 1,237 MB | 943 MB |
| the same and two Dent worktrees | 2,655 MB | 2,887 MB | 2,086 MB |

**What a crash does:** a crash in TypeScript will end the whole server, where it ends one linter today. cmod starts it again within seconds, and the write in progress goes through with a note. One trial crashed when it opened one file twice at once, which `engine/src/lsp.ts` prevents. Then 3,882 checks ran through both versions in one process, eight at a time, all right.

**What a new TypeScript costs:** TypeScript 7 had two releases in its first six months. The step from 7.0.2 to 7.1.2 changed 12 lines of our Go file. CI builds a library in about 3 minutes per kind of computer and keeps it. Each adds about 9 MB to the download.

**The Decision it adds**, 0028, linters run inside the server, which replaces 0003 and deletes its file:

> `tsc` and oxlint check each write from inside rulebook's server, because one process may stay running (Decision 0009) and a start of `tsc` costs seconds on a large project. An installed `tsc` can't be loaded, so rulebook carries the two newest TypeScript releases as libraries, one session per project. A project on another version gets its own `tsc` started for each write; no project gets another version's findings. oxlint loads from the project, in one worker thread.
>
> Beside each check the server compares the files `tsc` read with the disk and asks again when one changed, because `tsc`'s own file watching answers from a state up to 200 ms old.
>
> `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s. Stylelint runs under rulebook's own Bun.
>
> Rejected: one `tsc` process beside the server, which makes two; and one TypeScript session for all projects, which held 1.4 to 2.1 GB for three and took up to 2.1 s for a check when they were written at once.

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
+- Deviation: rulebook carries TypeScript itself, in the version the project installed <- A developer can run a project's own linters through the same check as its rules.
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

cmod, as today. The build will also use Go and TypeScript's source.

## Related work

- [One process](../../architecture/decisions/0009-rulebook-runs-one-process.md) is the Decision this builds.
- [Biome starts for each write](../../architecture/decisions/0027-biome-starts-for-each-write.md) ended Biome's share.

## Overlaps

cmod keeps one copy among its sessions. rulebook owns that one runs on the computer, because its program also starts it without cmod.

## Plan

1. One server per computer, also across versions.
2. oxlint in the server. Each folder then has one process fewer.
3. The TypeScript libraries, their build, and a session per worker. One process is then left.

## Verification

- `bun test tests/serve.test.ts -t process` in `engine/` writes a TypeScript file in three projects and finds no process the server started. It fails today.
- Two versions of the program each ask a question, in both orders, and one server is left, the newer one.
- `bun test tests/serve.test.ts -t importer` changes a file and checks its importer at once, 30 times, and gets the right answer each time. It fails today.
- Projects on 7.0.2, on 7.1.2, and on a third version of TypeScript, and on two versions of oxlint, each get their own version's findings, and no process is left.
- A changed `tsconfig.json`, oxlint config, and oxlint plugin each apply to the next write.
- The built program passes the first check on a Mac and Linux.

## Done when

- With three projects open and a TypeScript file written in each, one rulebook process runs after the writes: the first check above.
- In a paired run of whole checks in Dent, at least as many finish within 350 ms as today. The median stays within 40 ms of today's.
- 30 s after the last write, the server holds less memory than the server and its linters hold today, with the same folders open.

## Revisions

1. The first design.
2. The look for changed files runs beside the check, two TypeScript versions stay fast, one server runs across rulebook's versions, and only a write loads a project.
