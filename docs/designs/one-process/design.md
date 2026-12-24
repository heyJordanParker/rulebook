# At most one rulebook process stays running, however many projects are open

## Request

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03, on oxlint, Biome, and `tsc`</cite>

- **Biome can,** and it already starts for each write and ends.
- **oxlint can't in every project.** A start took 41 to 157 ms on a file of rulebook, and 235 to 812 ms on a file of cmod, whose config loads a plugin. It will be loaded inside rulebook's server.
- **`tsc` can't.** A start took 2.6 to 4 s on a Dent file, because it first reads the project. It will be loaded inside rulebook's server too.

> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

rulebook's server will be that one process. It will start no program that stays.

## Related requests

> okay, topic 5 is fine
> <cite>Jordan, 2026-11-03, on one server per computer, with one worker thread per project. The design keeps both</cite>

> The POINT of our rules is for them to run on edit.
> <cite>Jordan, 2026-12-03</cite>

Each write is still checked by the versions the project installed, and no check moves from the write to the commit.

> why are we we watchign FILES instead of AGENT WRITES?
> <cite>Jordan, 2026-11-04</cite>

`tsc` will stop watching the disk. The server looks at the files `tsc` read when a write asks.

> worth the complexity?
> <cite>Jordan, 2026-12-03, on keeping one oxlint running per project to save 45 ms on an edit</cite>

For 45 ms it was not. In cmod a start costs up to 812 ms, so there it is.

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18, on Dent's checker</cite>

Under `## Architecture`, the time a write waits says how far this gets.

## Problem

A developer runs many agents, and rulebook adds processes with every project they write in. For each project folder its server starts one `tsc` and one oxlint and keeps them for as long as an agent works there. Each worktree is a folder of its own, so more builders mean more processes. On 2026-12-24, `tsc` for three projects held 1.9 GB beside the server.

## Why

A developer can run more agents on one computer.

## Goal

none

## Current state

When a config changes, the server ends that folder's linters and starts others, and the ended ones stay in the process list as dead entries. The 0.18.6 server held 80.

`tsc` watches the disk itself and can answer from an old copy of another file. When a trial changed a file and checked its importer at once, 15 of 30 answers were wrong, and 2 of 30 after 200 ms.

## Solution

rulebook's server will load TypeScript's own language server as a library, and oxlint in a worker thread. Both answer each write from inside the server. A project that installed another version of either gets its own copy started for the write, and that copy ends with its answer.

## User's perspective

- An agent will no longer be refused, or let through, because of an old copy of another file.
- An agent's first TypeScript write in a project will no longer wait for the project to load, when it read a file there first.
- The one process will hold the memory the linters held before.
- A project on another version than rulebook's will wait for a start on each write. TypeScript 7.1.2 took 171 ms in a small project.

## UX

Three agents each write a TypeScript file in a project of their own. The process list then shows one rulebook server and nothing it started. rulebook has no UX.md.

## Architecture

```text
rulebook's server, one process
  main thread
    + holds oxlint in one worker thread, for every project
  worker thread per project                          (as today)
    + one TypeScript session in the loaded library
    a write -> the TypeScript session, told which files changed
            -> the oxlint thread
            -> Biome, or a project's other version: started, and it ends
- tsc --lsp per folder
- oxlint --lsp per folder
```

**TypeScript** is written in Go, and Go builds a program as a library with `-buildmode=c-shared`. rulebook will build TypeScript 7.0.2's own source that way, with one Go file of its own beside it. That file opens a session on a socket and lists the changed files a session read. `engine/src/lsp.ts` will speak to that socket as it speaks to a started `tsc` today.

**oxlint** ships as a library already, and its language server talks over standard input and output. One worker thread will hold it, and the server will point those two at a socket once it has printed its address. A changed oxlint config or plugin restarts only that thread.

**The mod** will tell the server which file an agent reads. The server then opens that file's TypeScript project, and the mod waits for nothing.

1. It copies ESLint, which runs its parser and its plugins inside its own process.
2. The Module's Precedent still holds.
3. The work needs the pending text, the project as it is on disk, and the version the project installed. Nothing new is stored on disk.
4. Today's Architecture supports it, and its workers stay.
5. No call of a User changes.

**The time a write waits.** 40 files of Dent, each checked clean and with a planted error, today's way and the new way in turn, at a load of 65 to 98:

| `tsc` on a write | median | 95th percentile |
| --- | --- | --- |
| today | 84 ms | 619 ms |
| in the server | 207 ms | 653 ms |

All 80 answers were the same. The look for changed files is about 30 ms of it, and it buys the right answer. Without it the medians were 185 ms today and 165 ms in the server. Neither way keeps every Dent write under 350 ms at that load, because TypeScript itself takes that long there. In the server, oxlint takes 3 to 10 ms, and up to 52 ms on the first check of a project.

**What a crash does:** a crash in TypeScript or oxlint will end the whole server, where it ends one linter today. TypeScript catches most of its failures per request, and cmod starts the server again within seconds, and the write in progress goes through with a note, as when a linter fails today.

**What the build adds:** the library is 25 MB, 8.5 MB packed, beside today's 140 MB program. GitHub's Linux machine built it for Linux and for the Mac in 2 min 35 s each, so no workflow needs a Mac. CI and the release keep the built file, so only a new TypeScript version builds it. A developer of rulebook will need Go once per version.

**The Decision it adds**, 0028, linters run inside the server, which replaces 0003 and deletes its file:

> `tsc` and oxlint check each write from inside rulebook's server, because one process may stay running (Decision 0009) and a start of `tsc` costs seconds on a large project. TypeScript is built from its own source as a Go library, one session per project. oxlint runs in one worker thread for all projects, because its language server speaks only over the process's standard input and output. A project that installed another version gets its own copy started for each write, so its findings are always those of its own version.
>
> Before each check the server compares the files `tsc` read with the disk and names the changed ones, because `tsc`'s own file watching answers from a state up to 200 ms old.
>
> `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s. A started oxlint and Stylelint run under rulebook's own Bun, where oxlint starts several times faster than under Node.
>
> Rejected: one `tsc` process beside the server, which makes two; TypeScript 6, which is JavaScript and loads without a build, because its findings are not those of the version projects install; one TypeScript session for all projects, where writes in several projects slow each other; and Biome as a library (Decision 0027).

Decision 0009 loses `(not built)` and its sentence on today's language servers.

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

cmod, as today. The engine's build will also use Go and TypeScript's source.

## Related work

- [One process](../../architecture/decisions/0009-rulebook-runs-one-process.md) is the Decision this builds.
- [Biome starts for each write](../../architecture/decisions/0027-biome-starts-for-each-write.md) ended Biome's share.

## Overlaps

none. cmod owns that one copy of the server runs, also after an update.

## Plan

1. oxlint in the server. Each folder then has one process fewer.
2. The TypeScript library, its build, and a session per worker. One process is then left.
3. The mod names each file an agent reads, so the first write does not wait.

## Verification

- `bun test tests/serve.test.ts -t process` in `engine/` writes a TypeScript file in three projects and finds no process the server started. It fails on today's code.
- The first write after a read of the project waits no longer than the writes after it.
- `bun test tests/serve.test.ts -t importer` changes a file and checks its importer at once, 30 times, and gets the right answer each time. It fails on today's code.
- A project with another version of TypeScript and of oxlint gets that version's findings, and no process is left.
- A changed `tsconfig.json`, oxlint config, and oxlint plugin each apply to the next write.
- The built program passes the first check on a Mac and on Linux.

## Done when

- With three projects open and a TypeScript file written in each, one rulebook process runs after the writes: the first check above.
- The median `tsc` check of a write in Dent takes under 350 ms at a load of 90, and its 95th percentile stays within 10% of today's in a paired run.
- The server holds no more memory than the server and its linters hold today, with the same three projects open.

## Revisions

1. The first design.
