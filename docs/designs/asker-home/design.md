# A check answers the same, whichever home folder the rulebook server started with

## Request

No post of the Architect asks for this fix. It brings back what a line of Capabilities.md promises:

> An agent can have a shell command, a tool call, or a Board post refused before it runs.
> <cite>Capabilities.md</cite>

A rule will refuse a command for what the command does, and never for the home folder of another session.

## Related requests

> At most we should have ONE running process
> <cite>Jordan, 2026-11-03</cite>

The one server stays, and it still answers for the whole computer.

## Problem

An agent deletes an unused file in its own worktree, and the rule on deletes refuses it. On 2026-12-25 the same command was refused at 07:26Z and passed at 07:52Z, with no change to the rule. Another server had taken over between. It reaches every session at once, because one server answers them all.

### Cause

Agents test programs with a home folder of their own, by setting `HOME`. When such a program asks first, it starts the server. Each worker gets the environment of the session that asks, but in Bun three calls ignore a worker's environment and read the server process's: `homedir()`, `Bun.spawn`, and `Bun.spawnSync`. The rule on deletes builds its allowed folders from `homedir()`, so it allowed only folders under the test's home.

With it taken away: with those calls reading the worker's environment, the rule reads the asking session's home folder.

With it back: the rule reads the other home folder, and refuses the command.

## Why

An agent does not reword or leave out work that was right.

## Goal

none

## Current state

A rule that reads `process.env.HOME`, or starts a program through `node:child_process` or `Bun.$`, gets the asking session's home folder. One that calls `homedir()`, `Bun.spawn`, or `Bun.spawnSync` gets the home folder of whoever started the server.

## Solution

In a worker, all of these calls will read the environment of the session that asks.

## User's perspective

- An agent gets the same answer from a check, whichever session started the server.
- A test with its own home folder gets that folder in every rule, also from a server a real session started.
- A rule stays as it is written.

## UX

An agent deletes a file in its worktree after another agent's test started the server with its own home folder. The delete passes.

rulebook has no UX.md, and no screen changes.

## Architecture

```diff
 rulebook __run_server            <- one process, with the first caller's HOME and PATH
 └── a worker                     <- one per project and environment, holds the asker's
+    ├── environment.ts           <- loads first: homedir and Bun's spawns read the worker's
     └── a rule
         ├── process.env          <- the asker's
         ├── node:child_process   <- the asker's
-        ├── homedir()            <- the first caller's
-        └── Bun.spawn, spawnSync <- the first caller's
+        ├── homedir()            <- the asker's
+        └── Bun.spawn, spawnSync <- the asker's
```

The change deletes `homeFolder` and each `env: process.env` the engine passed by hand, because both worked around this cause in the engine alone.

1. The worker keeps to Node's rule for a worker's own `env`: `process.env` in it is the worker's. Nothing comes from a second system.
2. The Module's Precedent still holds.
3. The work needs one fact, the asker's environment. It comes with each question, and the worker already holds it.
4. Today's Architecture supports it. The server already starts one worker per environment.
5. No call changes.

Rejected: a server for each home folder, because Decision 0009 keeps one process. Rejected: a server that always starts with the account's home folder, because a test with its own home folder would then read and write the real one.

**The time a check waits:** nothing is added. The calls are replaced once, when a worker starts.

## rulebook, `engine`

### Capabilities

```diff
 - An agent can read every rule that covers a file before it writes that file.
 - An agent can have its write refused, with the line it broke, before the file changes.
 - An agent can have its final reply refused, so it writes the reply again.
 - An agent can have a shell command, a tool call, or a Board post refused before it runs.
 - An agent can have its write or commit refused when the rule file it holds has a syntax error.
 - A developer can have a commit refused for an error the commit adds.
 - A developer can check a whole project, or only the files they name.
 - A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
 - A developer can run a project's own linters through the same check as its rules.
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

No line changes.

### Precedent

ESLint, with the deviations its Precedent.md lists. None is added.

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

Decisions: [one running process](../../architecture/decisions/0009-rulebook-runs-one-process.md) holds, because one server still answers for the computer.

Designs: [the server's folder](../server-folder/design.md) fixed the same kind of leak for the folder the server started in.

## Overlaps

none

## Plan

1. A worker's calls read the asker's environment, with the test, the Fact, and the changelog.

## Verification

- A test starts the server with one home folder and asks with another. Its rule compares `homedir()` and two started programs with `process.env.HOME`, and refuses the command before the fix.
- The script of the report prints `passed` twice on the built program. Today its second line says `refused`.

## Done when

- `cargo test --test hook whichever_home` passes in `cli/`.
- `bun run test` passes in the root.

## Revisions

1. The first design.
