# A version of rulebook is main as it stands

## Request

> 1. a worktree builds feature to COMPLETION & to a READY TO RELEASE STATE
> 2. then this goes to master
> 3. master literally only gets complete work
> <cite>Jordan, 2026-12-27</cite>

> the main branch is for work we thinks is ready (we still have release verification but we shouldn't be cherry picking shit & doing complex stuff like that; this is the most basic process I gave you)
> <cite>Jordan, 2026-12-27</cite>

rulebook's `master` is `main`. Its checks run on the branch of the thread, and its release takes a commit of `main` with no pick.

## Related requests

> agents should always push to their own worktree's branch, not directly to main
> <cite>Jordan, 2026-12-27</cite>

## Problem

rulebook's orchestrator cannot bring a finished thread to `main`. GitHub refuses a commit there without a green `test` and `mod`, and CI ran them only on `land/` branches. The shared push check takes only a branch named after its thread. The release steps picked commits, and 5 of the last 16 releases stopped at a conflict.

## Why

A finished fix reaches Users with no copy of it made by hand.

## Goal

none

## Current state

A release branch starts at the last version's tag, takes each finished commit by `git cherry-pick`, and its version commit is then picked back onto `main`.

## Root cause

1. A release stops at a conflict, because it copies commits out of `main` one by one.
2. It copies them, because `main` also held work nobody had finished checking.
3. The release steps were designed for that, in [release-branches](../../plans/release-branches.md).

**Root cause:** rulebook's release was built around unfinished work on `main`. The shared process no longer allows such work there, so the reason is gone.
**Also causes:** the version commit that had to be picked back onto `main`.
**Proof:** the 5 conflicts in a replay of the last 16 releases, and the `land/` line in `ci.yml` beside the push check's rule on branch names.
**Decided by:** rulebook's orchestrator

## Solution

1. `ci.yml` runs on each branch named after a thread.
2. The commit that raises the version comes to `main` from the release thread's branch, as any other commit.
3. A push of that commit to `release-<version>` publishes it.

## Ways

| What he wants | A commit of `main` pushed to `release-<version>` | A push to `main` publishes | Picks, as before |
| --- | --- | --- | --- |
| `main` gets only complete work | yes | yes | yes |
| no cherry-pick | yes | yes | no |
| a release is verified on its own | yes | no | yes |

A push to `main` that publishes gives each thread's push the power to release, with no release of its own to verify.

## User's perspective

Users install the same versions the same way. The orchestrator no longer copies a commit.

## UX

none

## Architecture

```diff
 a thread's branch
-├── land/<thread id>           CI runs here
+├── <thread id>                CI runs here
 ├── main                       takes a commit once CI is green
-├── release-<version>          the last version, with picked commits
+├── release-<version>          a commit of main
 └── release, npm, Homebrew     written by the Release workflow, unchanged
```

**The fault in today's Architecture:** two branches held finished work, `main` and the release branch, and an agent kept them equal by hand.

**The five questions**

1. One Precedent for branches, GitHub Flow, as the shared process has it.
2. ESLint stays the Precedent of rulebook itself.
3. One fact: the commit that is released. It stands on `main`.
4. Yes. The Release workflow already publishes whatever commit its branch names.
5. Yes. One push publishes.

**No check is added.** The shared rules already refuse a push of unfinished work, and a release that leaves a commit unnamed.

**Decisions:** none. Decision 0007 holds, because the workflow and its own commits are unchanged.

## rulebook, `.`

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

- Decisions: [0007](../../architecture/decisions/0007-release-ignores-its-own-commits.md) stays.
- Designs: [release-branches](../../plans/release-branches.md), whose picked commits this replaces.
- Other projects: dotfiles holds the shared process and its push check.

## Overlaps

none

## Verification

- A push of a thread's branch starts `ci.yml`, and `test` and `mod` pass.
- That commit reaches `main` with `git push origin <thread id>:main`.
- `docs/releasing.md` and `.claude/CLAUDE.md` name no pick and no `land/` branch.

## Done when

- `grep -rn 'cherry\|land/' .github docs/releasing.md .claude/CLAUDE.md` prints nothing.
- The next version's tag has a commit of `main` as its parent.

## Revisions

1. The first design.
