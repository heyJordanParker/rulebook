# At most one rulebook process stays running, however many projects are open

## Request

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03, on oxlint, Biome, and `tsc`</cite>

- **Biome can,** and it already starts for each write and ends.
- **oxlint's rules can,** with Bun 1.5. A start takes 26 ms.
- **`tsc` can't.** A start took 2.6 to 4 s on a Dent file, because it first reads the project.

> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

rulebook's server will be that one process, also after an update, and TypeScript will run inside it.

> hmm, the most recent bun 1.5 added some of this (I think ALL of this) natively
> <cite>Jordan, 2026-12-24</cite>

It added a linter that runs oxlint's rules, and rulebook will use it. It also added a type checker, but that one loads the project again for every check. In Dent, writing a file again then took 250 to 390 ms at the median, in place of 100 to 140 ms.

> also make sure this tracks from first principles & is what we'd build from scratch
> we don't want to patch this.
> <cite>Jordan, 2026-12-24</cite>

Agents write the same few projects all day. So the loaded project is worth keeping, in the one process that runs anyway, and everything else starts and ends.

## Related requests

> why are we we watchign FILES instead of AGENT WRITES?
> <cite>Jordan, 2026-11-04</cite>

`tsc` will stop watching the disk, and every check still runs on the write.

> worth the complexity?
> <cite>Jordan, 2026-12-03, on keeping one oxlint running per project to save 45 ms on an edit</cite>

No. It goes.

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18, on Dent's checker</cite>

37 of 39 checks in Dent did, today's way and the new way.

## Problem

A developer runs many agents, and rulebook adds processes with every project they write in. Its server keeps one `tsc` and one oxlint running for each folder that turns them on. Dent and constructor do, in every worktree. After an update a second server joins.

## Why

A developer sees one rulebook process on their computer, whatever their agents do.

## Goal

none

## Current state

`tsc` watches the disk itself and can answer from an old copy of another file. When a trial changed a file and checked its importer at once, 15 of 30 answers were wrong.

## Solution

rulebook's server will hold TypeScript itself. Its own Bun will check oxlint's rules, started for each write as Biome is. A newer rulebook will take the place of an older one.

## User's perspective

- An agent will no longer be refused, or let through, because of an old copy of another file.
- An agent will wait about 30 ms longer for the usual TypeScript write.
- An agent's first TypeScript write in a project will still wait for it to load, 2 to 4 s in Dent.
- Memory will still grow with each folder, and be about a fifth less than today between writes.
- A project on a TypeScript newer than rulebook's last release will wait for a start on each write.

## UX

Three agents write TypeScript in three projects, and the process list shows one rulebook server. rulebook has no UX.md.

## Architecture

```text
rulebook's server, one per computer
  main thread
    + ends when a newer rulebook starts
  worker thread per project                          (as today)
    + one TypeScript session, in the library of the project's version
    a write -> TypeScript, and beside it the look for changed files
            -> Biome: starts, and ends               (as today)
            + bun lint: starts, and ends             <- oxlint's rules
- tsc --lsp per folder
- oxlint --lsp per folder
- a server per version of rulebook
```

**TypeScript.** The libraries, 7.0.2 and 7.1.2 today, are each TypeScript's own Go source built with `-buildmode=c-shared`, and one Go file of ours, which opens a session and lists the changed files it read. `engine/src/lsp.ts` will speak to it as to a started `tsc` today. TypeScript 7 had two releases in six months, and the second changed 12 lines of our file. Each library adds 9 MB to the download.

**oxlint's rules.** The server starts its own program as Bun, with the pending text on standard input: `bun lint --stdin`. It reads the project's oxlint config and plugins, and gave every finding oxlint gives in four of our projects.

**One server.** Its socket and lock lose the version from their names. A newer program ends the running server and takes its place, and an older one asks the newer server, which keeps answering the questions of earlier releases.

1. It copies ESLint, which keeps its parser in its own process.
2. The Precedent holds, with one deviation more, below.
3. The work needs the pending text, the project on disk, and the version it installed. Nothing new is stored.
4. Today's Architecture supports it, and its workers stay.
5. No call changes.

**The time a write waits.** 39 Dent files were each checked with every rule and linter Dent turns on, today's way and the new way in turn, at a load of about 70.

| Whole check of a write | median | 95th percentile | within 350 ms |
| --- | --- | --- | --- |
| today | 128 ms | 515 ms | 37 of 39 |
| new | 159 ms | 479 ms | 37 of 39 |

All answers were the same.

In constructor, 36 checks with `bun lint` gave the same answers as today, and writing a file again took 76 ms at the median in place of 117 ms.

**The processor time a write takes.** A kept `tsc` uses about 270 ms in Dent today, and the library runs the same code. A `bun lint` adds 15 ms.

**The memory it holds,** with `tsc` turned on in each folder.

| Folders open | today | new, after the writes | new, between writes |
| --- | --- | --- | --- |
| rulebook, cmod, Dent | 1,144 MB | 1,237 MB | 943 MB |
| the same and two Dent worktrees | 2,655 MB | 2,887 MB | 2,086 MB |

**What a crash does:** a crash in TypeScript will end the whole server, where it ends one linter today. cmod starts it again within seconds, and the write in progress goes through with a note. One trial crashed when it opened one file twice at once, which `engine/src/lsp.ts` prevents, and 3,882 checks after it ran through.

**The Decision it adds**, 0029, TypeScript runs inside the server, which replaces 0003 and deletes its file:

> `tsc` checks each write from inside rulebook's server, because one process may stay running (Decision 0009) and a start of `tsc` costs seconds on a large project. So rulebook carries the two newest TypeScript releases as libraries, one session per project, because an installed `tsc` can't be loaded. A project on another version gets its own `tsc` started for each write. oxlint's rules run in rulebook's own Bun, started for each write.
>
> At each check the server looks for changes in the files `tsc` read, because `tsc`'s own file watching is up to 200 ms late.
>
> `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s. Stylelint runs under rulebook's own Bun.
>
> Rejected: one `tsc` beside the server, which makes two processes; one TypeScript session for all projects, which took up to 2.1 s for a check; and Bun 1.5's own type checker, which loads the project again for each check, which made writing a file again 150 to 250 ms slower. Once Bun can keep a project loaded, it replaces the libraries.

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

### Precedent

ESLint, with the deviations its Precedent.md lists, and one more:

```diff
+- Deviation: rulebook carries TypeScript and a linter for oxlint's rules itself <- A developer can run a project's own linters through the same check as its rules.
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

### Depends on

cmod, as today. rulebook is built with Bun 1.5 in place of 1.4, and with Go and TypeScript's source.

## Related work

- [One process](../../architecture/decisions/0009-rulebook-runs-one-process.md) is the Decision this builds.
- [Biome starts for each write](../../architecture/decisions/0027-biome-starts-for-each-write.md) ended Biome's share.

## Overlaps

cmod keeps one copy among its sessions. rulebook owns that one runs on the computer.

## Plan

1. One server per computer, also across versions.
2. rulebook on Bun 1.5, and `bun lint` for oxlint's rules. The kept oxlint goes.
3. The TypeScript libraries, their build, and a session per worker. One process is then left.

## Verification

- `bun test tests/serve.test.ts -t process` in `engine/` writes a TypeScript file in three projects and finds no process the server started. It fails today.
- Two versions of the program each ask a question, and only the newer one's server is left.
- `bun test tests/serve.test.ts -t importer` changes a file and checks its importer at once, 30 times, and gets the right answer each time.
- Projects on three versions of TypeScript each get their own version's findings.
- A changed `tsconfig.json`, oxlint config, and oxlint plugin each apply to the next write.
- A write with a planted oxlint error and a plugin's error gets both back.

## Done when

- With three projects open and a TypeScript file written in each, one rulebook process runs after the writes: the first check above.
- In a paired run of whole checks in Dent, at least as many finish within 350 ms as today, the median stays within 40 ms of today's, and a write takes at most a tenth more processor time.
- 30 s after the last write, rulebook holds less memory than today with the same folders open.

## Revisions

5. TypeScript stays loaded in the server, as in revision 3, and Bun 1.5 takes over oxlint's rules. With revision 4, writing a file again took about 3 times as long.
4. Bun 1.5's own checker and linter start for each write.
3. The usual write was measured.
2. One server runs across rulebook's versions, and only a write loads a project.
1. The first design.
