# A commit check stays under 350 ms, also when the commit holds many files

## Request

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18</cite>

A check gets its answer in under 350 ms. `rulebook check --staged`, which the git pre-commit hook runs, takes longer. A commit of a small project will take about 300.

## Related requests

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> <cite>Jordan, 2026-12-26</cite>

Every time below is work of the processor.

## Problem

An agent or a person commits, and waits for the check. A commit of ten small files worked for 555 ms, and one of 65 files for 1,776.

A commit that adds a submodule, or moves it to another commit, is refused with `git show :library failed: fatal: bad object :library`.

### Cause

1. A commit of ten files works for 555 ms. Bun takes 198 to 217 of it, and rulebook's own work outside the rules and linters 315 to 356.
2. That work is git. The check of ten files starts 27 programs, 20 of them `git show`: one for the staged text of each file, and one for its text in `HEAD`. Twenty of them take 400 ms on the clock, and one `git cat-file --batch` that reads the same twenty takes 28.

**Root cause:** the commit check asks git about one file at a time, so its cost grows with each file of the commit.

**Also causes:** the refused submodule. `git show` fails on a submodule's entry, and one failed question ends the whole check. The crowded temporary folder of the Mac was a cause of its own, which cost another 2 seconds, and it is empty now.

**Proof:** with one git program for all files, the same commit works for 272 to 339 ms, and with the code before for 466 to 507, nine times each in turn.

**Decided by:** rulebook's orchestrator

## Why

Every commit in every project with the hook waits for this check.

## Goal

none

## Current state

The check asks git for the changed paths three times, then starts two git programs for each file.

## Solution

1. **One `git diff --cached --raw`** names every change with its status, both paths of a rename, and the ids of the text before and after.
2. **One `git cat-file --batch`** reads every one of those texts.

A submodule's entry holds no text in this repository, so the check has nothing to read there and goes on.

## User's perspective

- A commit's check takes about 0.3 seconds in a small project, and hardly more with more files.
- A commit with a submodule is checked.
- Every finding stays the same.

## UX

none

## Architecture

```diff
 rulebook check --staged
-├── git diff, for the changed paths
-├── git diff, for the deleted paths
-├── git diff, for the renamed paths
-├── git show, for each file: its staged text
-├── git show, for each file: its text in HEAD
+├── git diff, for each change with the ids of its two texts
+├── git cat-file, for every text
 └── the linters, on a copy of the commit
```

**The fault in today's Architecture:** git already names both texts of every change in one answer, and the check asked again for each.

**The five questions**

1. One Precedent, ESLint. git's own batch mode reads the texts.
2. Yes, with no new deviation.
3. It needs each change, and its two texts. git stores both.
4. Yes, once it asks git once.
5. Yes. Nothing has to be set.

**No check is added.**

**The time a check takes:** the middle of nine runs falls from 491 to 295 ms with ten files. With 65 files, one run each fell from 1,776 to 493.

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
 - A rule author can read in a rule what a text draws on the Board, as cmod reads it.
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

ESLint, unchanged.

### API

```diff
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, `references`, and the types a config or a rule is written with.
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

- Decisions: none.
- Designs: [the suite works in a folder of its own](../suite-in-its-own-folder/design.md) found the crowded temporary folder.

## Overlaps

none

## Verification

- A commit of thirty files starts as many git programs as a commit of one.
- A commit that adds a submodule is checked.
- The code before and the new code give the same findings on rulebook's last ten commits, and on a commit with a rename, a deletion, a binary file, a link, and a path with a space and an accent.

## Done when

- `rulebook check --staged --profile-rules` on a project of seven small files works for less than 350 ms on this Mac, with the same findings.
- The two tests above pass, and both fail on today's code.
- `bun run test` passes in the root.

## Revisions

1. The first design.
