# The first check after a rule changed is as fast in a large project as in a small one

## Request

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18</cite>

A check of a write gets its answer in under 350 ms. In PHP# the first write after a rule changed waits for longer, because rulebook lists the project's rules again and, for a Markdown file, looks through its files again. Each will take about 0.1 seconds.

## Related requests

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> <cite>Jordan, 2026-12-26</cite>

Every time below is work of the processor.

## Problem

An agent in PHP# writes a file. Somebody has just changed a rule, so rulebook starts anew for that project, and the agent waits for it. The shared rules changed in 66 commits in three days, and each change does this to every project.

### Cause

1. The first check in PHP# worked for 2,475 ms, and the next 15 for a median of 0.86. In a trial with one rule, the first check after a change worked for 879 to 1,421 ms.
2. For a Markdown file, rulebook has to know whether a CLAUDE.md of the project imports it. So it asks git for every file of the project, and the disk about each of the 62,388, to find the CLAUDE.md files and the links to a rules folder.
3. The list of the project's rules asks git the same, to find each folder with a config. In the trial it worked for 530 to 601 ms after each change.
4. A changed rule replaces the project's worker, because a process can't unload a module. The new worker starts with nothing and asks all of it again, though a rule changes none of the project's files.

**Root cause:** a worker holds what it knows of the project's files together with the rules, so a changed rule throws both away.

**Also causes:** nothing else found, on the Board and in the designs of every project. The design "a finished tool call never waits for the rules to be listed again" took the wait of a finished call away, and left the next write's. This one takes most of that.

**Proof:** with the untracked files kept, the same trial works for 97 to 126 ms after each of five changes, and the list of rules for 81 to 91. With the code before put back, a test counts a second walk.

**Decided by:** rulebook's orchestrator

## Why

A change of one shared rule costs no agent in any project a wait.

## Goal

none

## Current state

The server starts a worker for each project, and replaces it when a file it read changed. The worker lists the project's files with `git ls-files`, tracked and untracked together, and asks the disk whether each one is a folder.

In PHP# git needs 0.03 seconds for the tracked files and 0.5 for the untracked ones, because it walks every folder for those. The disk needs 0.25 to 1.

## Solution

1. **The untracked files are looked for once.** The worker gives the server the untracked configs, CLAUDE.md files, and links to rules folders it found, a few paths. The server gives them to the worker that takes over after a change.
2. **The tracked files are listed again each time.** That is fast, and a config or a CLAUDE.md that a pull or a checkout brings in counts at once.
3. **The disk is asked only about files that can be links.** git says which tracked files are plain.

A file that newly appeared, such as a CLAUDE.md that a checked write creates, still starts a whole new walk.

## User's perspective

- An agent in a large project waits no longer after a changed rule than in a small one.
- A CLAUDE.md or a config that a shell command creates in a folder rulebook has not checked, and git does not track, counts later than today: once the project had no check for 15 minutes, and no longer at the next changed rule. One written with a checked write counts at once, as today.

## UX

none

## Architecture

```diff
 the server
 └── a worker for each project
-    └── lists every file, and asks the disk about each
+    ├── lists the tracked files, and asks the disk about links
+    └── lists the untracked files, once
 after a rule changed
 └── a new worker
-    └── lists every file again
+    ├── lists the tracked files
+    └── gets the untracked configs, CLAUDE.md files, and links from the server
```

**The fault in today's Architecture:** two facts with different lives, the rules and the project's files, live and end together.

**The five questions**

1. One Precedent, ESLint. eslint_d, whose server rulebook copies, keeps one worker for each project too.
2. Yes, with no new deviation.
3. It needs the project's configs, CLAUDE.md files, and links, stored once, and the rules, stored once. What they import is worked out from both.
4. Not today, because the worker held both. Now the server keeps the first.
5. Yes. Nothing has to be set.

**No check is added.**

**The time a check takes:** the first of a server worked for 873 to 1,448 ms in PHP#, and now works for 662 to 758. The first after a changed rule worked for 873 to 1,421, and now for 97 to 126. The list of rules after a change worked for 530 to 601, and now for 81 to 91.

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

- Decisions: [0009](../../architecture/decisions/0009-rulebook-runs-one-process.md) stays.

## Overlaps

none

## Verification

- After a rule changed, the next check runs no new search for untracked files, and holds the changed rule.
- A tracked CLAUDE.md or config that git brings in counts at the next change.
- In each project on this Mac, the old and the new code find the same imported files and the same rules.
- A CLAUDE.md that a checked write creates brings its imports in, also when another session's check runs before the write lands.
- In PHP#, the list of rules and the first check after a changed rule each work for less than 350 ms.

## Done when

- The tests above pass, and the first fails on today's code.
- `bun run test` passes in the root.

## Revisions

1. The first design.
