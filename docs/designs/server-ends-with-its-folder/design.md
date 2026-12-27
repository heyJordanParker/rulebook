# rulebook leaves no server behind when the folder it runs in is deleted

## Request

> can they be near instant WITHOUT staying runnning?
> also I don't want to have 30 fucking running processes for ONE fucking mod. At most we should have ONE running process.
> <cite>Jordan, 2026-11-03</cite>

- **"At most we should have ONE running process":** one rulebook server for the whole computer. A server that no program can reach any more breaks that, and this design ends it.
- **"near instant WITHOUT staying running":** rulebook 0.20.0 took out the checkers that stayed loaded. This design changes nothing there.

## Related requests

> Shit should be fast & not accumulate.
> <cite>Jordan, 2026-12-26</cite>

## Problem

A test or an agent gives its commands a temporary folder of its own. rulebook starts a server in it. The test ends and deletes the folder, and the server runs on for 30 minutes, though no program can ask it anything. On 2026-12-27 three such servers ran on Jordan's Mac beside the shared one. Each holds up to about 50 MB.

### Cause

1. A test of dotfiles ran a check with its own temporary folder and deleted that folder. Its server was still in the list of running programs 22 minutes later.
2. A server ends only when nobody asked it anything for 30 minutes. It never looks whether its socket still exists.

**Root cause:** the server's end is decided by time alone. Nobody decided what happens to a server that can't be reached.

**Also causes:** dotfiles' test helper has code of its own that looks for this server and ends it. I searched the designs of every project and the Board, and found no other Problem with this cause.

**Proof:** a check with a private temporary folder left its server running after the folder was deleted. In the new test the server ends by itself, and with the old code put back it does not.

**Decided by:** rulebook's orchestrator

## Why

Tests and agents can use a folder of their own as often as they like, and nothing of rulebook piles up on the computer.

## Goal

none

## Current state

Each check with a temporary folder of its own leaves a server running for 30 minutes.

## Solution

A server that a program started looks once a minute whether its socket still exists, and ends when it does not. The same look ends it after 30 minutes with no question.

## Ways

| What has to be true | Look once a minute | Watch the folder | Each caller ends its server |
| --- | --- | --- | --- |
| A server whose folder is deleted ends by itself | yes | no | no |
| A server whose folder still stands runs on | yes | yes | yes |
| A server ends after 30 minutes with no question | yes | yes | yes |

- **Watch the folder:** Bun reported nothing in the runs where the folder itself was deleted, so the server ran on in the test.
- **Each caller ends its server:** dotfiles' test helper does that today, and three servers still stayed.

## User's perspective

The person whose computer runs agents has one rulebook server running, and at most for a minute one that a test left behind. Nothing else changes.

## UX

none

## Architecture

```diff
 a server a program started
-└── ends 30 minutes after the last question
+└── looks at its socket once a minute, and ends when
+    ├── the socket is gone
+    └── the last question is 30 minutes old
```

The server that cmod starts for the Claude Code mod gets no such look, because cmod ends it.

**The fault in today's Architecture:** the server's end depended on a timer that knows nothing of whether anybody can reach it.

**The five questions**

1. One Precedent, ESLint. eslint_d, which the server already follows, also ends when idle.
2. Yes, with no new deviation.
3. It needs the time of the last question and whether the socket exists. The file system holds the second, and nothing stores it again.
4. Yes. One timer decides both ends, where a timer was set again at every question.
5. Yes. Nothing has to be set.

**No check is added.**

**Decisions:** none. [rulebook runs at most one process of its own](../../architecture/decisions/0009-rulebook-runs-one-process.md) stays, and this keeps it true for temporary folders.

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

- A server started in a folder ends by itself after that folder is deleted.
- A server whose folder still stands answers as before.

## Done when

- The new test passes, and fails on the code before.
- `bun run test` passes in the root.

## Revisions

1. The first design.
