# An agent brings a name in before it uses it

## Request

Jordan posted no request for this. constructor's orchestrator filed it, for a builder who hit it five times in one piece of work:

> An agent changes one file in several small edits. When the first edit uses a name and the next one adds its import, rulebook refuses the first with `bun/TS2304`, "cannot find name".

Agents are told the order before they edit, so they write the import first.

> an edit that uses a name whose import comes in the agent's next edit of that file is not refused, a file that still lacks the import when the turn ends or at the commit is

This is not built. The edit stays refused, because of Jordan's words below, and agents stop sending it.

## Related requests

> The POINT of our rules is for them to run on edit. If our rules are SHIT or SLOW, FIX them.

> loops should be stopped on file edits, not commits

Every type error keeps refusing the edit, as he wants.

He also answered "finish the work" to the Proposal that said the type check stops an agent from using what doesn't exist, such as a function it never imported. That stop stays where it is.

## Problem

An agent changes a file in small edits. It writes the code that uses a name first, and the import or the declaration next. rulebook refuses the first edit, lets the second through, and the agent sends the first again.

On Jordan's Mac, 325 edits were refused with a missing name between 2026-12-19 and 2026-12-25. 297 were in Dent and 28 in constructor.

In the last 12,000 messages of four such sessions, 181 edits were refused for only a missing name:

- 145 were sent again word for word.
- 35 came back changed, and still used the name.
- 1 dropped the name.

In the same sessions, 101 edits were refused for another type error, and about half were sent again unchanged. One such error is an export its module does not have yet.

### Cause

No agent is told that the order of its edits matters. rulebook gives an agent every rule that covers a file before it writes there, but the type check is a linter and not a rule, so nothing tells the agent what it refuses. The agent learns it from the refusal.

- With it taken away: four agents that read the order first made one change to rulebook's own code, over several files. None of their edits was refused for its order.
- With it back: four agents got the same change without that line. Each had one edit refused, because it passed an argument to a function before it changed the function. One of them wrote "The one refused edit was only an ordering problem".

The trial is small, and it ended once the edits were made, while the agents still tested them. An easier change to one toy project showed no refusal for order in either group, so it says nothing.

## Why

An agent spends its rounds on the work, not on sending correct code twice.

## Goal

none

## Current state

- The edit that uses the name first is refused. The edit that adds the import first passes, with a warning for an unused import.
- The rules an agent reads before it writes a TypeScript file say nothing about the type check.

## Solution

`recommended` gets one more rule, `rulebook/define-before-use`. Its text tells the agent the order, and it flags nothing itself. The type check stays exactly as it is.

## User's perspective

- An agent reads the order once, with the other rules of the file, and sends each edit once.
- An agent that still uses a name too early is refused, as today, so a wrong name never reaches the file.

## UX

**The case again.** The agent is about to edit a component to call `schemaLoaded`. Among the file's rules it reads:

> Write what code uses before the code that uses it: first the import, the declaration, the export, or the new file, then the edit that uses it.

It adds the import, then the call. Both edits pass.

**The agent forgets.** It writes the call first. The edit is refused with "Cannot find name 'schemaLoaded'.", as today.

rulebook has no UX.md.

## Architecture

```text
an agent is about to write a TypeScript or JavaScript file
  it reads the rules that cover the file
    rulebook/define-before-use   <- new, only where `bun` or `tsc` is a linter
an agent's edit
  the type check refuses a missing name, a missing export, a wrong type   <- as today
```

1. The design copies `rulebook/no-self-approval`, the built-in rule whose text also tells an agent how to go on, in `engine/src/builtins.ts`.
2. ESLint's Precedent holds. That an agent reads a rule's description before it writes is a deviation Precedent.md already lists.
3. A project that type checks no edit never shows the line, because nothing there refuses the edit.
4. A project turns the line off as it does any rule: `'rulebook/define-before-use': 'off'`.
5. No call changes.

It adds no time to a check, because the rule checks nothing.

**Rejected:**

- A missing name that only warns on the edit. It moves the stop to the commit, against Jordan's words, and lets a wrong name into the file.
- The order in the refusal's own message. The agent has lost the round by then.

No Decision changes.

## rulebook, `.`

### Capabilities

```text
- An agent can read every rule that covers a file before it writes that file.
- An agent can have its write refused, with the line it broke, before the file changes.
- An agent can have its final reply refused, so it writes the reply again.
- An agent can have a shell command, a tool call, or a Board post refused before it runs.
- An agent can have its write or commit refused when the rule file it holds has a syntax error.
- A developer can have a commit refused for an error the commit adds.
- A developer can check a whole project, or only the files they name.
- A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
- A developer can run a project's own linters through the same check as its rules.
- A developer can fail a pull request that weakens a rule without a reason.
- A developer can let one refused call through once.
- A developer can see how often each rule fired.
- A developer can see how long each check takes.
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

No line changes. The first one, "An agent can read every rule that covers a file before it writes that file", now holds for the type check too.

### Precedent

ESLint, with the deviations its Precedent.md lists. None changes.

### API

```text
- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.
```

No entry changes.

### Depends on

cmod, as today.

## Related work

- [Bun checks JavaScript and TypeScript](../../architecture/decisions/0029-bun-checks-javascript-and-typescript.md): it stays the checker, and refuses the same edits.

## Overlaps

none

## Plan

1. The rule, its line in `recommended`, and its test.
2. The table of built-in rules in the documentation, and the changelog.

## Verification

- An engine test reads `rulebook inspect rules`. The rule covers a `.ts` and a `.tsx` file in a project whose linter is `bun`, and covers neither where the linter is only `biome`. It goes red without the rule.
- After the release, a count of a week of refused edits in Dent and constructor is compared with the 325 above.

## Done when

- `bun test tests/settings.test.ts -t "comes before its use"` passes in `engine/`.
- `bun run test` passes.

## Revisions

3. The refusal stays on the edit, and agents read the order before they write. The design quotes Jordan's words on where a stop belongs, and covers every type error the order causes.
2. The counts come from a second, exact run, and the design names what the other type errors do.
1. The first design.
