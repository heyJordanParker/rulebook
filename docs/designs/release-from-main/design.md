# A release starts for a commit that is already on `main`

## Request

The orchestrator of rulebook met it while releasing. It is no post of the Architect.

## Related requests

none

## Problem

Whoever releases rulebook pushes a commit of `main` as `release-<version>`, as `docs/releasing.md` says. No Release run starts, and nothing says so. It happens at every release now, because each one reaches `main` first.

## Why

Without a run no computer gets the version.

## Goal

none

## Current state

The `Release` workflow starts for a commit GitHub has not seen, and skips one it has.

## Root cause

1. The push brings no changed file, because its commit is on GitHub already.
2. The workflow has a path filter, and GitHub's rule for one is: "If there are no files changed, the workflow will not run."

The decision is that the changed files of a push say whether it is a release. Decision 0007 made it, so that the commit a release makes itself starts no second run. A release's commit was new to GitHub then. A push of `main`'s commit as `release-0.0.1` started no run.

## Solution

The commit a release makes itself is known by its message, `release v<version>`.

## Ways

| What the releaser needs | The path filter, as today | The commit's message | Release first, then `main` |
| --- | --- | --- | --- |
| A commit on `main` is released | no | yes | no |
| A release's own commit runs no job | yes | yes | yes |
| `main` has the version before Users do | yes | yes | no |

cmod releases with the same steps, and chose the message for the same fault.

## User's perspective

- The orchestrator can release a commit of `main` with one push.

## UX

The orchestrator pushes `main`'s commit as `release-0.21.2`. The Release run starts, and publishes it.

UX.md: none.

## Architecture

```text
push of release-<version>
  the commit's message starts with "release v" -> the job is skipped   <- new
  else                                         -> the release runs, whatever files changed
```

1. It copies cmod's release workflow, as today.
2. ESLint still holds for the whole Module.
3. The work needs one fact, which commit a release made itself. `cmod publish` writes it into the message.
4. Today's Architecture supports it.
5. No call changes.

Decisions: `0007-release-ignores-its-own-commits.md` becomes this:

> `release.yml` skips its job for a commit whose message starts with `release v`, because `cmod publish` pushes that commit to the release branch with a deploy key, and such a push starts workflows.

## rulebook, `.`

### Capabilities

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

No line changes.

### Precedent

ESLint, with the deviations its Precedent.md lists. None changes.

### API

- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, `references`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.

No entry changes.

### Depends on

cmod, as today.

## Related work

Decisions: 0007

Designs: none

Other projects: cmod makes the same change to its own workflow.

## Overlaps

none

## Verification

- Push a commit GitHub already has as `release-0.0.1`. A run starts, and stops because the branch and the version differ, so nothing is published.
- Push an empty commit named `release v0.0.1` on top of it. Its run skips the job.

## Done when

- A push of a release branch whose commit is already on GitHub starts the Release workflow.
- The commit a release makes itself runs no job.

## Revisions

1. The first design.
