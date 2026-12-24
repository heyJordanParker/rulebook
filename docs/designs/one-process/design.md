# At most one rulebook process stays running, and each mistake has one checker

## Request

> can they be near instant WITHOUT staying runnning?
> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

Every checker starts for a write and ends. Only rulebook's server stays.

> hmm, the most recent bun 1.5 added some of this (I think ALL of this) natively
> also make sure this tracks from first principles & is what we'd build from scratch
> we don't want to patch this.
> <cite>Jordan, 2026-12-24</cite>

It added all of it: types, mistakes, and format. Bun becomes the one checker of JavaScript and TypeScript.

> it doesn't make critical shit clear like what CAPABILITIES does tsc give us
> it proposes stacking MORE options for checking with no clear capability ownership & a fuckton of duplication
> <cite>Jordan, 2026-12-24, on revision 6</cite>

`## Architecture` names what each checker gives an agent and its one owner.

## Related requests

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18, on Dent's checker</cite>

79 of 104 writes were, against 83 today.

> worth the complexity?
> <cite>Jordan, 2026-12-03, on keeping one oxlint running per project</cite>

No. It goes.

## Problem

A developer turns on three checkers for one language. Biome, oxlint, and `tsc` each read a file whole, and overlap: since 2026-11-30, Biome and `tsc` complained about the same write 252 times. rulebook keeps a `tsc` and an oxlint running for each project folder, 2.7 GB with five folders open. After an update a second server joins.

## Why

A developer sets up one checker for a language, and an agent hears of a mistake once.

## Goal

none

## Current state

Dent runs Biome and `tsc` on TypeScript, and constructor runs oxlint and `tsc`. Both report unused code in Dent.

## Solution

rulebook will run Bun 1.5's checker, which is built into the program rulebook ships, for each write. Biome, oxlint, and `tsc` leave rulebook. One server runs on a computer, whatever the versions.

## User's perspective

- An agent is told of every kind of mistake it is told of today, but two: an ARIA attribute on an element with no role that takes it, which Biome reported on three prototype files, and a stray semicolon in JSX, reported once.
- The first write in a project no longer waits 1 to 4 s for `tsc` to load it, but 0.6 to 1 s.
- Writing one file again takes longer: 209 to 249 ms at the median, in place of 83 to 111 ms.
- A write with a type error is refused after about 1.2 s. One write in 70 has one.
- A developer moves the settings of Biome and oxlint into `bunfig.toml`, and 25 of Dent's 631 files in `admin/` get formatted anew. The imports of 331 more change their order.

## UX

An agent writes a wrong type and an unused import in three projects. It gets both from one checker, and one rulebook process is left. rulebook has no UX.md.

## Architecture

```mermaid
flowchart TB
  write["An agent's write"] -->|asks| server["rulebook's server, one per computer"]
  server -->|runs| rules["The project's rules"]
  server -->|"JavaScript, TypeScript: types, inside the server"| types["Bun's type check"]
  server -->|"JavaScript, TypeScript, CSS, JSON: starts, ends"| lint["Bun's linter, with bun/format"]
  server -->|"CSS: starts, ends"| stylelint["Stylelint"]
  server -->|"PHP: starts, ends"| pint["Pint or Mago"]
```

**What each checker gives an agent, and its owner.** The counts are reports since 2026-11-30.

| An agent's write is checked for | today | owner after |
| --- | --- | --- |
| names and imports that don't exist, 506 | `tsc` | Bun's type check |
| wrong arguments, fields, props, and types, 338 | `tsc` | Bun's type check |
| unused code, 935 | Biome, oxlint, `tsc` | Bun's linter |
| format and import order, 235 | Biome | Bun's linter |
| React hooks, 88, and accessibility, 45 | Biome | Bun's linter |
| other mistakes, 102 | Biome, oxlint | Bun's linter |
| syntax, 28 | Biome, oxlint, `tsc` | Bun's linter |
| what only one project forbids | its rules, Biome plugins | its rules |

**Types.** `Bun.build` with `check` and the pending text checks the file and its imports, plus the project's files that add global types. 9 of 889 Dent files then showed an error the whole project does not have. So an error is confirmed by the whole project before it refuses. No error was missed in 189 planted.

**Mistakes and format.** The server starts its own program as Bun: `bun lint --stdin`, with the rule `bun/format`. For CSS and JSON it is `bun fmt --stdin-filepath`.

**One server.** Its socket and lock lose the version. A newer program ends the running server, and an older one asks the newer.

1. It copies ESLint: one linter, one config, plugins for the rest.
2. The Precedent holds, with one deviation fewer to come: rulebook no longer keeps other linters running.
3. The work needs the pending text and the project on disk. Nothing is kept between writes.
4. Today's Architecture supports it.
5. No call changes.

**The time a write waits**, the whole check of 26 Dent files, 104 writes, both ways in turn, at a load of 80 to 150.

| Write | today, median | new, median | within 350 ms, today | new |
| --- | --- | --- | --- | --- |
| first of a file | 140, 204 ms | 202, 188 ms | 19 of 26 | 20 of 26 |
| again | 83, 111 ms | 249, 209 ms | 44 of 52 | 39 of 52 |
| with an error, before it is confirmed | 176, 191 ms | 225, 295 ms | 20 of 26 | 20 of 26 |

The slowest 5% got faster: 477 to 887 ms, in place of 574 to 2,848 ms. At a load of 200, writing a file again took about 530 ms in place of 230 ms.

**Processor time** is about 300 ms a write, as today. **Memory** is about 280 MB in place of 2.7 GB with five folders.

**The Decision it adds**, 0029, Bun checks JavaScript and TypeScript, which replaces 0003 and 0027 and deletes their files:

> rulebook checks JavaScript and TypeScript with the checker of its own Bun, started for each write, because one checker for a language reports a mistake once and leaves no process running (Decision 0009). A type error counts only once the whole project confirms it.
>
> Each other language has one checker too, and a project's own bans are its rules, never a second linter's plugins.
>
> Rejected: Biome, oxlint, and `tsc` side by side, which overlap; TypeScript as a library inside the server, which answers a repeated write about 100 ms sooner but needs a build of TypeScript in every release and gigabytes of memory; and Bun's saved results, which load the whole project and were slower.

Decision 0009 loses `(not built)`, and gains that a newer server replaces an older one.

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

### Precedent

ESLint, with the deviations its Precedent.md lists.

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

`linters` in a config takes `bun` in place of `biome`, `oxlint`, and `tsc`. A config that names one of the three gets an error that says so.

### Depends on

cmod, as today. rulebook is built with Bun 1.5.

## Related work

- [One process](../../architecture/decisions/0009-rulebook-runs-one-process.md) is the Decision this builds.

## Overlaps

none left between checkers of one language.

## Plan

1. One server per computer, also across versions.
2. rulebook on Bun 1.5, with the checker `bun`.
3. Dent and constructor move their settings, and Dent its four Biome plugins into its rules. Their orchestrators do it.
4. `biome`, `oxlint`, and `tsc` leave rulebook.

## Verification

- `bun test tests/serve.test.ts -t process` in `engine/` writes a TypeScript file in three projects and finds no process the server started. It fails today.
- Two versions of the program each ask, and only the newer server is left.
- A write with one planted mistake of each row above gets each back once.
- Every TypeScript file of Dent, unchanged, gets no type error.

## Done when

- With three projects open and a TypeScript file written in each, one rulebook process is left: the first check above.
- In a paired run in Dent, the median of every kind of write without an error is under 350 ms.

## Revisions

7. Bun is the one checker of JavaScript and TypeScript, Biome's part included. Refused in 6: three checkers with no clear owner, and TypeScript carried by rulebook.
6. The Proposal's words.
5. TypeScript stays loaded in the server, and Bun takes oxlint's rules.
4. Bun's checker and linter start for each write, beside Biome.
1 to 3. TypeScript inside one server.
