# In a project with no config, rulebook adds no rule

## Request

> Global always applying: no modern linter does this
> That's non-negotiable. Our rules need a global layer as well. Users are free to put whatever they want inside it.
> <cite>Jordan, 2026-11-03</cite>

rulebook has this layer, and it stays as it is.

> rulebook, by default, will not add any global rules
> <cite>Jordan, 2026-11-03</cite>

`rulebook/no-self-approval` will wait for a config, as every other built-in rule does.

> is the rest clean?
> <cite>Jordan, 2026-11-03</cite>

He was answered that day. That answer moved `rulebook/imports` into `recommended`, and this design moves the one rule still left.

## Related requests

none

## Problem

A developer who installs rulebook gets a rule they never turned on. In a new repository with no config, `rulebook inspect rules` lists `rulebook/no-self-approval`. Every agent there reads its text as a session starts, and every shell command is checked against it. It happens in each project with no config. How many developers outside this business met it is unknown.

### Cause

`rulebook/no-self-approval` is the one built-in rule whose own severity is `error`. The others are `off` until a config sets them.

With it taken away: the new test in `engine/tests/settings.test.ts` lists no rule in a project with no config.

With it back: the same test lists `rulebook/no-self-approval`.

## Why

A developer can install or update rulebook and know that no project changes until its config says so.

## Goal

none

## Current state

The rule is on everywhere, and only a config that sets it to `off` ends it.

## Solution

The rule will be off by default, and `recommended` will turn it on. `recommended` is the config object that turns on the other built-in rules, and `rulebook init` writes it into each new config.

## User's perspective

- A developer with no config will see no rule, and no agent of theirs will read one.
- A developer whose config extends `recommended` will keep the rule and its text.
- A developer whose config doesn't extend `recommended` will lose the rule on the update, and gets it back with one line. The changelog gives that line.
- Without the rule, an agent can run `rulebook approve` for its own refused call.
- Jordan's agents will see no change. His global config extends `recommended`, so dotfiles needs no edit. Each release carries both halves of the change, so no session is without the rule in between.

## UX

A developer installs rulebook and opens a session in a project with no config. The session shows no rulebook rule. They run `rulebook init`, and the next session shows the rules `recommended` turns on, this one included.

rulebook has no UX.md, and no screen changes.

## Architecture

```text
built-in rules, every one off                          <- no-self-approval joins them
  -> recommended turns on imports, broken-links, stale-references,
     toolchain-contradictions, duplicate-instructions,
     no-self-approval                                  <- added
       -> a config extends recommended
            the person's global config, or a project's
              -> the rules a session shows and checks
```

1. It copies ESLint, where no rule is on until a config turns it on, and `js.configs.recommended` turns on the ones most projects want.
2. The Module's Precedent holds for the whole system, and more closely than before.
3. The work needs one fact, whether a config turned the rule on. The config stores it.
4. Today's Architecture supports it.
5. No call changes.

**The time it takes:** nothing is added. The suite takes 52 s, inside its limit of 90 s.

**The Decision it changes**, 0013, loses its `(not built)` mark and its sentence on this rule:

> rulebook adds no rule and runs no linter by itself. A project's config or the person's global config turns each one on, so installing or updating rulebook never changes how a project works.
>
> The global config applies in every project, although no modern linter has one, because a lesson learned in one project then holds in all of them.
>
> Rejected: checks that are on by default, because they change projects that never asked for them.

## rulebook, `.`

### Capabilities

```diff
 - An agent can read every rule that covers a file before it writes that file.
 - An agent can have its write refused, with the line it broke, before the file changes.
 - An agent can have its final reply refused, so it writes the reply again.
 - An agent can have a shell command, a tool call, or a Board post refused before it runs.
 - An agent can have its write or commit refused when the rule file it holds has a syntax error.
 - A developer can have a commit refused for an error the commit adds.
 - A developer can check a whole project, or only the files they name.
 - A developer can run a project's own linters through the same check as its rules.
 - A developer can fail a pull request that weakens a rule without a reason.
 - A developer can let one refused call through once.
 - A developer can see how often each rule fired.
 - A developer can see how long each check takes. (not built)
 - A developer can keep a slow rule out of an agent's writes.
 - A developer can set how long a check may take.
 - A developer can ban comments that switch a rule off.
 - A developer can use the same rules in every agent harness rulebook hooks.
 - A rule author can write a rule as a pattern, a script, or a check an agent runs.
 - A rule author can have Jev check a rule in place of Claude.
 - A rule author can check any file, in any language.
 - A rule author can compare a file with what it held before the write.
 - A rule author can choose whether a rule refuses a write or only warns.
 - A rule author can turn a rule on for one folder, one project, or every project.
 - A rule author can turn a rule on for only the agents that hold a role.
 - A rule author can name what a rule found in its message and its fix.
 - A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
 - A mod author can set which rules check each session.
 - A mod author can have rules check the messages their mod sends.
 - A mod author can read the results of a `/rulebook` run, and hear when they change.
```

No line changes.

### Precedent

ESLint, with the deviations its Precedent.md lists. None is added.

### API

```diff
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
 - `rulebook check`: the findings of files, a commit, or text on stdin, as text or JSON.
 - `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
 - `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
 - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
 - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
 - `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

No call changes. `recommended` turns on one more rule.

### Depends on

cmod, as today.

## Related work

- [Only a config turns a check on](../../architecture/decisions/0013-a-config-turns-on-every-check.md) is the Decision this design finishes.

## Overlaps

none

## Plan

1. The rule waits for a config, and `recommended` turns it on. A project with no config then has no rule.
2. The docs, the changelog, and the Decision.

## Verification

- `bun test tests/settings.test.ts -t 'with no config'` in `engine/` lists no rule and lets `rulebook approve` run with no config. Once a config extends `recommended`, it lists the rule and refuses the call. It fails on today's code.
- `rulebook inspect rules` lists the same rules, severities, and texts before and after the change in seven projects under Jordan's global config: rulebook, Dent, constructor, copium, PHP#, totalrecall, and cmod.
- `bun run test` passes in the root.

## Done when

- With no config, a project has no rulebook rule, and with a config that extends `recommended` it has this one and refuses `rulebook approve`: `bun test tests/settings.test.ts -t 'with no config'` in `engine/`.
- Jordan's global config lists the rule with its text in each project of his: `rulebook inspect rules`.

## Revisions

1. The first design.
