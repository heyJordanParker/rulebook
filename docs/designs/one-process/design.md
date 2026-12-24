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

99 of 132 writes were, against 104 today, and half of every kind.

## Problem

A developer turns on three checkers for one language. Since 2026-11-30, Biome and `tsc` complained about the same write 252 times. rulebook keeps a `tsc` and an oxlint running for each project folder, 2.7 GB with five folders open. After an update a second server joins.

## Why

A developer sets up one checker for a language, and an agent hears of a mistake once.

## Goal

none

## Current state

Dent runs Biome and `tsc` on TypeScript, and constructor runs oxlint and `tsc`.

## Solution

rulebook will run Bun 1.5's checker for each write, and Biome, oxlint, and `tsc` leave. One server runs on a computer, whatever the versions.

## User's perspective

- An agent is told of every kind of mistake it was told of since 2026-11-30, but two: an ARIA attribute on an element with no role that takes it, which Biome reported on three prototype files, and a stray semicolon in JSX, reported once. Biome's check for a JSON key written twice also goes, and reported none.
- Its first write in a project waits 0.5 to 2.3 s, in place of 2 to 6 s. That happens once a project folder, and today after each 15 quiet minutes.
- Writing one file again takes about 250 ms, in place of about 100.
- A write that changes what a file used everywhere exports takes 0.3 to 0.9 s, because the files that use it are checked again.
- A developer writes the settings of Biome in `bunfig.toml`. Bun reads those of oxlint as they are. 25 of Dent's 631 files in `admin/` get formatted anew, and the imports of 331 more change their order.
- They no longer choose the checker of JavaScript and TypeScript, or its version. Both come with rulebook, and its changelog names each change of version.

## UX

An agent writes a wrong type and an unused import in three projects. One checker names both, and one process is left. There is no UX.md.

## Architecture

```mermaid
flowchart TB
  write["An agent's write"] -->|asks| server["rulebook's server, one per computer"]
  commit["A commit or a whole check"] -->|starts| engine["rulebook's engine, which ends"]
  server -->|runs| rules["The project's rules"]
  server -->|"JavaScript, TypeScript: starts, ends"| bun["Bun: check, lint, fmt"]
  server -->|"CSS: starts, ends"| stylelint["Stylelint"]
  server -->|"PHP: starts, ends"| pint["Pint or Mago"]
  engine -->|runs the same| rules
  engine -->|"the whole project"| bun
  bun -->|"reads and writes"| saved[("Saved results, in rulebook's state folder")]
```

**What each checker gives an agent, and its owner.** The counts are reports since 2026-11-30.

| An agent's write is checked for | today | owner after |
| --- | --- | --- |
| names and imports that don't exist, 506 | `tsc` | `bun check` |
| wrong arguments, fields, props, and types, 338 | `tsc` | `bun check` |
| unused code, 935 | Biome, oxlint, `tsc` | `bun lint` |
| format and import order, 235 | Biome | `bun lint` |
| React hooks, 88, and accessibility, 45 | Biome | `bun lint` |
| an import loop, 4, and other mistakes, 98 | Biome, oxlint | `bun lint` |
| syntax, 28 | Biome, oxlint, `tsc` | `bun lint` |
| mistakes in CSS, 0 | Biome, Stylelint | Stylelint |
| format of CSS, 2, and of JSON, 0, and JSON that can't be read, 0 | Biome | `bun fmt` |
| what only one project forbids | its rules, Biome plugins | its rules |

A finding both would give, such as unused code, comes from its owner alone.

**Types.** `bun check --incremental` saves its results, and next time checks only what a change reaches. So it checks the whole project, and nothing stays loaded. It reads files from disk, so for a write the server makes a temporary folder with the pending text and links to the rest of the project. The saved results stay in rulebook's state folder, one file of about 2 MB named after its project folder. When a project's worker starts, rulebook deletes the files of folders that are gone. Writes in one project take turns, about 0.2 s each. The agent hears only of its own file, as today.

**Mistakes and format.** `bun lint --stdin`, with the rules `bun/format` and `import/no-cycle`.

**A commit and a whole check** run `bun check` and `bun lint` over the project, and find what breaks in other files. In Dent that took 2.1 to 2.5 s and 0.7 to 1.0 s, in place of 17 to 18 s for `tsc` and 9 to 10 s for Biome, so a commit waits 3 s, not 27.

**One server.** Its socket and lock lose the version. A newer program ends the running server, and an older one asks the newer.

1 and 2. It copies ESLint: one linter, one config, plugins for the rest. `### Precedent` names the one new deviation.
3. The work needs the pending text, the project on disk, and what the last check found. Only the last is stored.
4 and 5. Today's Architecture supports it, and no call changes.

**The time a write waits**, the whole check, each way in turn: 22 files of Dent and 11 of constructor, 132 writes. The load was 133 to 253.

| Write | Dent today | Dent new | constructor today | constructor new |
| --- | --- | --- | --- | --- |
| first of a file | 251, 125 ms | 305, 252 ms | 603 ms | 331 ms |
| again | 116, 79 ms | 261, 268 ms | 92 ms | 225 ms |
| refused for a type error | 173, 108 ms | 256, 279 ms | 61 ms | 336 ms |
| within 350 ms | 77 of 88 | 69 of 88 | 27 of 44 | 30 of 44 |

All 33 planted type errors were found. When another file changed on disk just before, 20 of 20 answers were right, and today 15 of 30 were.

**Processor time** is about 490 ms a write in Dent. Today it is 250 to 380 ms for `tsc`, and Biome's start beside it. **Memory** is about 200 MB while a check runs, in place of 2.7 GB kept with five folders.

**The Decision it adds**, 0029, Bun checks JavaScript and TypeScript, which replaces 0003 and 0027 and deletes their files:

> rulebook checks JavaScript and TypeScript with the checker of its own Bun, started for each write, because one checker for a language reports a mistake once and leaves no process running (Decision 0009). It saves its results between checks, so a write checks the whole project's types without loading it all again.
>
> Each kind of mistake has one owner in each language. A project's own bans are its rules, never a second linter's plugins.
>
> The checker's version comes with rulebook. The changelog names each new version.
>
> Rejected: Biome, oxlint, and `tsc` side by side, which overlap; TypeScript kept loaded, which holds gigabytes; and a type check of only the file and its imports, which showed errors the project does not have in 9 of 889 files.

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
- - A developer can run a project's own linters through the same check as its rules.
+ - A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
+ - A developer can run a project's own linter for CSS, PHP, Python, Lua, and shell through the same check as its rules.
 - A developer can fail a pull request that weakens a rule without a reason.
 - A developer can let one refused call through once.
 - A developer can see how often each rule fired.
 - A developer can see how long each check takes.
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
+- Deviation: the checker of JavaScript and TypeScript comes with rulebook, where ESLint loads the parser a project installed <- A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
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
3. Dent and constructor, the only projects known to run these checkers, move their settings, and Dent its four Biome plugins into its rules. Their orchestrators do it.
4. `biome`, `oxlint`, and `tsc` leave rulebook.

## Verification

- `bun test tests/serve.test.ts -t process` in `engine/` writes a TypeScript file in three projects and finds no process the server started. It fails today.
- Two versions of the program each ask, and only the newer server is left.
- A write with one planted mistake of each row above gets each back once.
- Every TypeScript file of Dent, unchanged, gets no type error.
- A file changes on disk, and the next write of a file that uses it is right, 30 times.
- A commit that breaks another file's types is refused.
- A project folder is deleted, and its saved file goes at the next start of a worker.

## Done when

- With three projects open and a TypeScript file written in each, one rulebook process is left: the first check above.
- In a paired run in Dent and constructor, the median of every kind of write is under 350 ms, a refused one included.

## Revisions

9. Says who finds unreadable JSON, and when saved results are deleted.
8. Bun saves the results of its type check, so it checks the whole project within the limit. Refused in 7: a second check of 1 s, and no word on commits, the lost choice of checker, or CSS.
7. Bun is the one checker. Refused in 6: three checkers with no clear owner.
