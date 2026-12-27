# A builder can change the global rules in any worktree

## Request

The dotfiles orchestrator filed it, after a builder of theirs met it. It is no post of the Architect.

## Related requests

none

## Problem

An agent changes the global rules on a thread's own branch, in a worktree of dotfiles. In `packages/rulebook` of that worktree no command is checked, and `git commit` fails. Both say `the plugin "global" is already named by /Users/jordan/dotfiles/packages/rulebook/rulebook.config.ts`. It happens at every call there. The builder had to name the worktree's rules as the global ones by hand, for a test and for a commit.

## Why

Each thread is built in a worktree of its own, so every change of a global rule meets this.

## Goal

none

## Current state

The rules hold in the root folder of dotfiles, and in the rest of a worktree. In the worktree's own rule folder nothing is checked.

## Root cause

1. rulebook refuses to load there, because two configs name the plugin `global`.
2. `settingsOf` merges the global config with the nearest one. It drops one of them only when both are the same file.
3. The global config is a link into dotfiles. The worktree holds the same config at another path.

The decision is that a config is known by its path alone. It was made when the rules were only changed in the root folder. With a config known by its repository and its place in it, the same calls are checked. With that taken out, they fail again.

## Solution

Where the nearest config is the global config's copy in another worktree of its repository, it stands in for the global one.

## Ways

| What the builder needs, and what agents have today | A variable, as today | The copy, in its own folder | The copy, in the whole worktree |
| --- | --- | --- | --- |
| Calls are checked in the worktree's rule folder | no | yes | yes |
| A changed rule is committed with nothing set | no | yes | yes |
| Work on other files of an old branch keeps the newest rules | yes | yes | no |

The last way would check every command in an old worktree with that branch's old rules, though those rules are not being changed there.

## User's perspective

- A builder can try and commit a changed rule in its worktree, with nothing to set.
- The rest of the worktree keeps the global rules.

## UX

An agent runs `cmod board post cmod "hello"` in `packages/rulebook` of a worktree. It is refused, as in the root folder. Then the agent commits a changed rule, and the commit is checked with the rules of that worktree.

UX.md: none.

## Architecture

```text
settingsOf
  the nearest config is the global one's copy
    in another worktree of its repository  -> the copy, in the global one's place   <- new
  else                                     -> the global config, then the nearest one
```

Two configs are copies when their paths inside their worktrees are equal and both worktrees share one `.git` folder. A worktree names that folder in its `commondir` file, which git documents in gitrepository-layout.

Two repositories that both name a plugin `global` still fail, because nothing says which one is meant.

1. It copies ESLint alone. The global config is a deviation of today.
2. ESLint still holds for the whole Module.
3. The work needs one fact, which config is the global one here. Git holds it.
4. Today's Architecture supports it, because one function merges the configs.
5. No call changes.

Decisions: none.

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

Decisions: none

Designs: none

Other projects: dotfiles can then take the variable out of its Board test.

## Overlaps

none

## Verification

- `bun run test engine/tests/settings.test.ts`: in a worktree, a rule that only the copy holds refuses a command in the copy's folder and nowhere else. A commit there is refused for a broken rule, and passes without one. Two repositories with the same plugin name still fail.
- In a worktree of a copy of dotfiles, a post in another project's channel is refused, and a changed rule commits.

## Done when

- In `packages/rulebook` of a new worktree of dotfiles, a post in another project's channel is refused, as in the root folder.
- A commit of a rule there passes with no variable set.

## Revisions

1. The first design.
