# A check answers the same, whichever folder the rulebook server started in

## Request

No post of the Architect asks for this fix. It brings back what a line of Capabilities.md promises:

> An agent can have a shell command, a tool call, or a Board post refused before it runs.
> <cite>Capabilities.md</cite>

A rule will refuse a command for what the command does, and never because a folder is gone.

## Related requests

> At most we should have ONE running process
> <cite>Jordan, 2026-11-03</cite>

The one server stays, and it still answers for the whole computer.

## Problem

An agent pushes a release to production, and a rule refuses the push. The rule runs `cmod` to find the release's thread, `cmod` fails, and the rule takes that for no thread. On 2026-12-25 this refused a correct push twice within a minute, until another server took over. It reaches every session at once, because one server answers them all.

### Cause

The first program that asks a question starts the server, and the server keeps that program's folder as its own. Agents delete their temporary folders. Each program a rule starts without naming a folder then starts in a folder that is gone.

With it taken away: with the server started in `/`, a rule's program runs after the first folder is deleted.

With it back: the same program fails, and the rule refuses the command.

## Why

An agent does not repeat or work around a step that was right.

## Goal

none

## Current state

A server started in a folder that stays works. One started in a folder that is later deleted fails each such program for as long as it runs.

## Solution

The server will start in `/`, which nobody deletes.

## User's perspective

- An agent gets the same answer from a check, whichever session started the server.
- A rule that needs the project's folder names it, as before. The server's own folder was the first caller's, so no rule could rely on it.

## UX

An agent pushes a release after another agent deleted the folder the server started in. The push passes.

rulebook has no UX.md, and no screen changes.

## Architecture

```diff
 rulebook hook, check, or the mod
 └── rulebook __run_server      <- holds the lock
-    └── the engine             <- runs in the first caller's folder
+    └── the engine             <- runs in /
         └── a rule's programs  <- start in the engine's folder unless the rule names one
```

1. The server copies `daemon(3)`, which moves a server to `/` so that it holds no folder of its caller. The server already drops the first caller's environment for the same reason.
2. The Module's Precedent still holds.
3. The work needs no fact. The caller's folder comes with each question.
4. Today's Architecture supports it.
5. No call changes.

**The time a check waits:** nothing is added.

## rulebook, `cli`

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

- [One running process](../../architecture/decisions/0009-rulebook-runs-one-process.md) holds, because one server still answers for the computer.
- An earlier fix handles a question that names a deleted folder. This one is about the server's own folder.

## Overlaps

none

## Plan

1. The server starts in `/`, with its test, its Fact, and the changelog.

## Verification

- A test starts the server from a folder, deletes that folder, and checks a command with a rule that runs `/bin/pwd -P`. The rule refuses it before the fix.
- The script of the report prints `passed` four times. Today its last line is `refused`.

## Done when

- `cargo test --test hook a_program_a_rule_runs` passes in `cli/`.
- `bun run test` passes in the root.

## Revisions

1. The first design.
