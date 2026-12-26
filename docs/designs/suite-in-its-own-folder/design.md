# The full test suite works for less than 90 processor seconds

## Request

> I want to time everything in processor seconds, not clock seconds. In all proejcts.
> [...]
> Shit should be fast & not accumulate.
> <cite>Jordan, 2026-12-26</cite>

`bun run test` works for at most 90 processor seconds with every test it holds, also in a new worktree, and leaves nothing in the temporary folder.

## Related requests

> TESTS TAKE LESS THAN 2 F*CKING MINUTES. THE FULL F*CKING SUITES. TESTS ARE HOW AGENTS ITERATE ON F*CKING SHIT. NOT A F*CKING ONE-HOUR CHECK TO RUN ON DEPLOY.
> ...
> FIX THE ROOT F*CKING PROBLEMS.
> <cite>Jordan, 2026-12-23</cite>

The limit for a full suite is 90 seconds.

## Problem

Every agent that changes rulebook runs the whole suite before each push, and every agent on the Mac pays for it. It works for 127 processor seconds, and for about 170 in a new worktree.

### Cause

1. 78 of the 127 seconds are work of the system, twice as much as the tests' own programs do.
2. The same lint works for 0.02 seconds in a small folder and for 0.17 in the Mac's temporary folder. The tests put their projects there, and so do the checks they start.
3. Bun lists every folder above a file it loads. The Mac's temporary folder holds 208,907 entries, because the tests of many projects leave theirs behind.
4. rulebook's suite leaves 7 folders there at each run too, because a test that stops a server in the middle of a check leaves that check's folder.
5. In a new worktree nothing of the Rust program is built. Building every crate again works for 42 seconds.

**Root cause:** the suite works in places it does not own. Its folders stand in the one temporary folder of the whole computer, and its Rust build stands in a worktree that is always new.

**Also causes:** a commit check works for 2.2 seconds on this Mac, because rulebook puts the commit's copy in the same temporary folder. That is a thread of its own, because it changes the product.

**Proof:** the same suite, with only its temporary folder changed, worked for 77 and for 73 seconds. With the crowded folder back, it worked for 127.

**Decided by:** rulebook's orchestrator

## Why

An agent gets the suite's answer sooner, and the Mac has more left for the others.

## Goal

none

## Current state

`scripts/test.sh` runs the types, the tests, and the Rust checks side by side. `scripts/run-tests.ts` starts the tests, and keeps its report in a folder it makes and deletes.

## Solution

1. **The suite has a temporary folder of its own.** `scripts/run-tests.ts` makes one folder in `/tmp`, gives it to the tests as their temporary folder, and deletes it at the end, with all they left in it.
2. **A new worktree starts from the root checkout's Rust build.** `scripts/test.sh` clones it when the worktree has none. The clone takes no space on the Mac's disk, and goes with the worktree.
3. **The test of a rule on a busy computer keeps the processors busy for less long.** It loads the project first, and fills the processors only for the check it measures. It worked for 8.3 seconds, and now for 3.3.

## User's perspective

- An agent runs the suite as before, and each test still runs each time.

## UX

none

## Architecture

```diff
 bun run test
 ├── the engine's types
 ├── the tests
-│   └── folders in the computer's temporary folder
+│   └── folders in one folder of this run, deleted at its end
 └── the Rust checks
-    └── a build from nothing in each new worktree
+    └── a clone of the root checkout's build in each new worktree
```

**The fault in today's Architecture:** the suite's speed depends on what other projects leave on the computer.

**The five questions**

1. One Precedent, ESLint, unchanged.
2. Yes, with no new deviation.
3. The suite needs one temporary folder and one Rust build.
4. Not today, because both belong to somebody else, or to nobody.
5. Yes. Nothing has to be set.

Rejected: one Rust build folder shared by every worktree, because each worktree adds its own part to it and nothing deletes that part.

**No check is added.**

**The time a check takes:** unchanged. The suite worked for 127 processor seconds, and now works for 75. In a new worktree it worked for about 170, and now works for 85.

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

- Decisions: [0006](../../architecture/decisions/0006-a-stopped-test-runs-once-more.md) stays.

## Overlaps

none

## Verification

- The full suite passes in a new worktree and again in the same one, with all 288 tests, and works for less than 90 processor seconds each time.
- After a run, `/tmp` and the Mac's temporary folder hold nothing the run made there through its temporary folder.

## Done when

- `bun run test` works for at most 90 processor seconds, with every test it holds today.

## Revisions

1. The first design.
