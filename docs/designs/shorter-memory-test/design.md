# The test of the server's memory ends in time on a busy Mac

## Request

none. The agent that builds rulebook met it in three full suites.

## Related requests

> TESTS TAKE LESS THAN 2 F*CKING MINUTES. THE FULL F*CKING SUITES.
> <cite>Jordan, 2026-12-23</cite>

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> <cite>Jordan, 2026-12-26</cite>

## Problem

The agent that builds rulebook runs the full suite before each push. On a busy Mac the memory test is stopped after 60 seconds and runs once more. That costs up to 30 seconds, and the suite can end as failed for no fault.

## Why

The agent gets a true answer from one run of the suite.

## Goal

none

## Current state

The test sends the server 30 writes of a 100 KB file, and fails when the server's memory passes 300 MB.

## Root cause

1. The test was stopped after 60 seconds in three full suites, while no write in it hung.
2. It works for about 3 processor seconds, and a busy Mac gives it a small part of a processor. So its clock time grows with its work.
3. Most of its work proves nothing. A server that keeps its syntax trees passes 300 MB at write 14, and the test sends 30.

**Root cause:** the test sends 30 writes, a number nobody measured against the limit it checks.

**Also causes:** nothing. The other memory test counts replaced workers, and was not stopped.

**Proof:** with the collection of trees taken out, the server held 316 MB after 14 writes and 607 after 26. With it, the server never passed 137 MB in 30.

**Decided by:** rulebook's orchestrator

## Solution

The test sends 16 writes. Its limit of 300 MB, the size of the file, and the suite's limit of 60 seconds stay.

## Ways

| What has to be true | 16 writes of 100 KB | 10 writes of 300 KB | A longer time limit |
| --- | --- | --- | --- |
| The test works for less | yes | no | no |
| A server that keeps its trees fails | yes | yes | yes |
| Today's server passes under 300 MB | yes | no | yes |

10 writes of 300 KB took the server to 365 MB. A longer limit changes no work, and a hung test then keeps an agent waiting longer.

## User's perspective

- An agent runs the suite as before. The memory test does about half the work, and still catches a server that keeps its trees.

## UX

none

## Architecture

```diff
 the memory test
-├── 30 writes of 100 KB
+├── 16 writes of 100 KB
 └── the server's highest memory is under 300 MB
```

**The five questions**

1. One Precedent, ESLint, unchanged.
2. Yes, with no new deviation.
3. The test needs enough writes for kept trees to pass the limit, and no more.
4. Yes. Only the number was wrong.
5. Yes. Nothing has to be set.

**No check is added.**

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

- Decisions: [0002](../../architecture/decisions/0002-collect-trees-every-500000-characters.md) sets when the server collects its trees, and [0006](../../architecture/decisions/0006-a-stopped-test-runs-once-more.md) sets the limit of 60 seconds. Both stay.

## Overlaps

none

## Verification

- `bun run test engine/tests/memory-trees.test.ts` passes, and fails with the collection of trees taken out of `engine/src/rules.ts`.

## Done when

- Three full suites in a row pass on a busy Mac with no second run of this test.

## Revisions

1. The first design.
