# A rule reads a thread, a person, or a time as the Board draws it

## Request

> we're just stacking PATCHES & HACKS on top of problems & not shifting left & NOT thinking about the first principles
> <cite>Jordan, 2026-12-23</cite>

It comes through dotfiles, whose accepted design "every check reads a post as the Board does" removes the patterns our checks copied from the Board. That design needs one thing of rulebook: a rule can call cmod's own reading of a text. This design gives it that.

## Related requests

none beside the one above

## Problem

An agent writes a post with a time at the end of bold text, in the form the Board draws. A check refuses it, because the check reads the time by a pattern of its own and takes the closing `**` for a part of it. This happened three times on 25 December. Three fixes in two days changed such patterns, in 8 files.

### Cause

1. The check and the Board read the same text by two patterns.
2. cmod publishes its reading as `references(text)`, but a rule can't call it. In rulebook 0.19.8 a rule that imports `@cmodjs/core/mod.js` fails with `Cannot find package '@cmodjs/core'`.
3. A folder of rules has no `node_modules`, so rulebook itself gives a rule the one module `@cmodjs/rulebook`, and nothing in it reads a reference.

**Root cause:** rulebook gives a rule no reading of what a text draws, though rulebook checks each Board post and holds the cmod that reads it. It stands in `engine/src/api.ts`, the module a rule imports.

**Also causes:** two checks of dotfiles that read a thread written with `@` wrong. The dotfiles design holds them.

**Proof:** a test holds a rule that calls `references`. On `main` the rule finds nothing, because it does not load. With the export it finds the time in `**due at @time:2026-12-25T13:34Z.**`.

**Decided by:** rulebook's orchestrator

## Why

A check of a post is wrong only when its rule is wrong, never because it reads the post in another way than the Board.

## Goal

none

## Current state

- A rule imports `defineRule` and types from `@cmodjs/rulebook`, which rulebook serves at runtime.
- The engine holds `@cmodjs/core` 35.5.0 for `parseShell`. A `@command` rule already gets what cmod reads in a shell line.
- dotfiles holds patterns of its own for the forms the Board draws.

## Solution

`@cmodjs/rulebook` exports cmod's `references`, with its types. A rule imports it from the package it already imports:

```ts
import { defineRule, references } from '@cmodjs/rulebook'
```

`references` reads a text alone. It needs no Board, no session, and no cmod on the computer.

**The write-rule Skill** gains one line about the call. The sentence "A name that is no node kind stops the rule" leaves it to make room, because the error itself says that, and `docs/rules.md` keeps it.

**The version:** rulebook holds one cmod version, and the Board on the computer can be newer. The pattern in 35.5.0 is the same as on cmod's `main` today. When cmod adds a form, rulebook takes the new version, as it does for `parseShell`.

**Refused:** serving `@cmodjs/core/mod.js` to a rule under its own name. That gives a rule all of cmod, with calls that need a session, and makes a second package a rule can import.

## User's perspective

- A rule author reads a reference with one call, and writes no pattern.
- A rule written before works as it does today.

## UX

none

## Architecture

```diff
 a rule file
 └── imports `@cmodjs/rulebook`, served by `engine/src/modules.ts`
     ├── defineRule
+    └── references   <- from `@cmodjs/core/mod.js`, which the engine holds
```

**The fault in today's Architecture:** rulebook gives a rule cmod's reading of a shell line, and not of a text, so each rule about a post had to copy it.

**The five questions**

1. One Precedent, ESLint, whose rules get what the parser read. The Board post is the existing deviation "a rule also checks a reply, a shell command, a tool call, and a Board post".
2. Yes, with no new deviation.
3. It needs the text alone. What it draws is worked out from it, in one place, by cmod.
4. Yes. The engine already holds the package.
5. Yes. One call for one text.

**No check is added.**

**The time a check takes:** the module loads once when the server's worker starts, for about 2 ms of the processor more than `parseShell`'s, which it already loads. A check without the call does no more work than before.

**Decisions:** none.

## rulebook, `engine`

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
+- A rule author can read in a rule what a text draws on the Board, as cmod reads it.
 - A rule author can check another tool's calls as a message of their own.
 - A rule author can turn a rule on for only the agents that hold a role.
 - A rule author can name what a rule found in its message and its fix.
 - A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
 - A mod author can set which rules check each session.
 - A mod author can read the rules that check a session.
 - A mod author can have rules check the messages their mod sends.
 - A mod author can read the results of a `/rulebook` run, and hear when they change.
```

The new line joins `Capabilities.md`.

### Precedent

ESLint, unchanged.

### API

```diff
-- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
+- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, `references`, and the types a config or a rule is written with.
 - `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
 - `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
 - `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
 - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
 - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
 - `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

`references(text)` answers each reference in the text, in order, as `{ kind, id, start, end }`. `kind` is `agent`, `person`, `thread`, `channel`, `project`, or `time`, and `text.slice(start, end)` is the form as written. cmod's type also lists `artifact`, which no text holds in this form. A form inside code is found too, though the Board leaves it as plain text, and `docs/rules.md` says so. The types `FoundReference` and `ReferenceKind` come with it. It is cmod's own function, unchanged.

### Depends on

cmod, as today: `references` joins `parseShell` from `@cmodjs/core`.

## Related work

- dotfiles changes its checks to this call once every computer runs the rulebook that has it.

## Overlaps

none. cmod alone reads a reference, and rulebook passes the function on.

## Verification

- A rule in a folder with no `node_modules` finds the time in `**due at @time:2026-12-25T13:34Z.**` and a thread written with `@`, and finds nothing in a bare thread id.
- The same rule runs in the built program, which holds its packages inside itself.

## Done when

- The test above passes, and fails on today's code.
- In a released rulebook, a rule in a folder with no `node_modules` gets one time, `2026-12-25T13:34Z`, from that text.
- `bun run test` passes in the root.

## Revisions

1. The first design.
2. It says that a form inside code is found too, that no text holds an artifact, and what leaves the Skill.
