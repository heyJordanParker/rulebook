# An agent's turn ends without a wait for the whole turn's messages

## Request

No post of the Architect asks for this fix. It makes a line of Capabilities.md fast:

> An agent can have its final reply refused, so it writes the reply again.
> <cite>Capabilities.md</cite>

rulebook will ask cmod for the session's last two messages, and take the reply from them.

## Related requests

> under 350 ms
> <cite>Jordan, 2026-12-18, on the checks of a write</cite>

The request at a turn's end is held to the same limit.

## Problem

An agent finishes its work and writes its reply. The turn does not end until rulebook has checked that reply. The agent and whoever waits for its answer wait meanwhile. On 2026-12-26, 203 ends of turns in 18 sessions on one Mac waited 5.5 seconds each, and the request for the turn's messages was 2.8 of them.

### Cause

1. A turn ends, and the agent waits 5.5 seconds. The request for the turn's messages takes 2.8 of them, by the hook times of 18 sessions.
2. rulebook asks for every message of the turn, because cmod's question at the end of a turn holds no reply. cmod reads a whole turn from the session's stored record each time.

**Root cause:** `beforeTurnEnd` in cmod's Public API leaves out the answer that `onTurnEnd` has.

**Also causes:** nothing found, on the Board or in the code of rulebook and cmod.

**Proof:** both requests ran in turn at the same ends of turns, at a load of 305 to 390. The last two messages took 2, 2, 3, 15, 118, and 257 ms. The whole turn, of 19 and 24 messages, took 267, 1517, 1691, 2271, 4035, and 25175 ms. Both found the same reply every time.

**Decided by:** cmod's orchestrator. cmod gets only critical bug fixes until its rewrite, so its `answer` waits for that.

## Why

An agent's answer reaches its reader sooner, at the end of every turn.

## Goal

none

## Current state

rulebook reads the whole turn, and checks the last reply in it.

## Solution

rulebook will ask for the session's last two messages, which cmod holds in memory. When they hold no reply of this turn, it reads the whole turn as before.

## User's perspective

- An agent waits less at the end of a turn.
- Every reply that is refused today is still refused, on the same text.

## UX

An agent writes its reply, and the turn ends or the refusal comes sooner. The refusal is the same.

No screen changes, and UX.md stays as it is.

## Architecture

```diff
 the end of a turn
 └── rulebook's mod, `beforeTurnEnd`
-    ├── asks cmod for every message of the turn     <- read from the stored record
+    ├── asks cmod for the session's last 2 messages <- held in cmod's memory
+    │   └── no reply of this turn among them: every message of the turn, as before
     └── asks the rulebook server to check the reply
```

1. cmod's own docs read a session's answer with `messages({ last: 1 })`. This copies that call. Two are read, because a notice can follow the reply.
2. ESLint's Precedent holds for the whole system.
3. The work needs one fact, the turn's last reply. Claude Code hands it to cmod as the turn ends, and cmod keeps it.
4. cmod's Public API does not pass that fact on yet. This is the shorter request rulebook can make until it does, and it goes when `answer` is there.
5. No call changes.

A message names its turn, so a reply of an older turn is never taken. In the recent turns of 8 sessions, the reply was the last message in 30 of the 32 turns that held one, and a notice followed it once.

**The time a turn's end waits:** the request drops as the proof shows. A turn with no reply among the last two messages waits for one short request more.

## rulebook, `src`

### Capabilities

```diff
 - An agent can read every rule that covers a file before it writes that file.
 - An agent can have its write refused, with the line it broke, before the file changes.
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
 - A rule author can check another tool's calls as a message of their own.
 - A rule author can turn a rule on for only the agents that hold a role.
 - A rule author can name what a rule found in its message and its fix.
 - A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
 - A mod author can set which rules check each session.
 - A mod author can read the rules that check a session.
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

- Decisions: [Only the main agent's final reply is checked](../../architecture/decisions/0024-only-the-main-agents-final-reply-is-checked.md) holds, because the session's messages are the main agent's.
- Designs: [No step record](../no-step-record/design.md) made another part of the same wait faster.
- Other projects: dotfiles makes its rule on left programs faster, which is most of the rest of this wait.

## Overlaps

none

## Verification

- A test ends a turn whose reply is followed by four tool messages, and that reply is refused. The same test ends the next turn with no reply, and no older reply is checked in its place.
- A session runs the new mod, and its hook times give the time of its requests.

## Done when

- `call cmod:messages rulebook` averages under 350 ms in `cmod sessions read hooks <session> --json`, in a session on the new version.
- `bun run test` passes in the root.

## Revisions

1. The first design.
