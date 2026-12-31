# A rule refuses a Codex or Antigravity write that breaks it

## Request

The Architect has not posted about this. infinity builder 2 filed it on 2026-12-31, while it ran the Plugins build on each Harness:

> Rulebook 0.22.0 refuses nothing for these writes, before or after they run.
> - Codex writes with `apply_patch`. A patch that adds `console.log(1)` under a rule that forbids it gets an empty answer.
> - `agy acp` writes with `write_file(Path, Content)` and edits with `edit_file(Path, Target, Replacement)`. Rulebook reads `CodeContent`, not `Content`.

- `apply_patch` is Codex's one file tool. Its input is a patch: `*** Begin Patch`, one `*** Add File:`, `*** Update File:`, or `*** Delete File:` block per file, then `*** End Patch`. An update block holds hunks, each line marked with a space for context, `-` for a line that goes, and `+` for a line that comes. rulebook reads the first file's path today and no text. This design reads every file and its text.
- `write_file` and `edit_file` are Antigravity's file tools. rulebook reads `CodeContent`, `TargetContent`, and `ReplacementContent`. This design also reads `Content`, `Target`, and `Replacement`.

## Related requests

> At most we should have ONE running process
> <cite>Architect, 2026-11-03</cite>

This design adds no process. The hook asks the server it asks today.

## Problem

A person runs agents on Codex or Antigravity with rulebook's hooks. Every file write there lands unchecked, while the same write in Claude Code is refused. The builder hit it on both Harnesses, and I reproduced it on 0.22.0 with a write that adds an em dash to `README.md`:

- Claude Code `Write`: refused by `global/block-em-dashes`.
- Codex `apply_patch` adding the same file: no answer, the write runs.
- Antigravity `write_file` with `Path` and `Content`: no answer, the write runs.
- Antigravity `write_file` with `TargetFile` and `CodeContent`: refused.

## Why

A rule written once holds for the agent on every Harness rulebook hooks, as `rulebook init` promises.

## Goal

> You write a rule once, and no Agent's work breaks it again.
> <cite>rulebook's CLAUDE.md</cite>

## Current state

Shell commands are refused on both Harnesses. File writes are not checked at all.

## Root cause

`claude_tool` in `cli/src/hook/events.rs` turns a Harness's write into Claude Code's `Write` or `Edit` by looking up its fields in one list of names shared by every Harness. Antigravity's `Content`, `Target`, and `Replacement` are in no list, so the call reaches the engine as a `Write` with a path and no text, and the engine checks an empty file.

For `apply_patch`, the hook passes the patch through untranslated, and `editedText` in `engine/src/edit.ts` has no case for it. The engine finds the first file's path and checks an empty text.

The decision behind both: the engine was built to check Claude Code's three file tools, and each other Harness was mapped onto them by lists of names, with no test of a real write per Harness. A Harness whose names differ, or whose tool has no Claude Code twin, falls through to an empty write.

## Solution

The hook reads Antigravity's three names, and the engine reads every file of an `apply_patch` with the text it has after the patch, and checks each file as it checks a Claude Code write.

## Ways

- A Codex patch that breaks a rule is refused
  - CURRENT: no. A: yes. B: yes.
- An Antigravity write that breaks a rule is refused
  - CURRENT: no. A: yes. B: yes.
- One running process
  - CURRENT: yes. A: yes. B: yes.
- A patch over several files is refused for any of them
  - CURRENT: no. A: yes. B: yes.
- Claude Code writes are checked as today
  - CURRENT: yes. A: yes. B: yes.

A reads the names in the hook and the patch in the engine. B makes the hook split a patch into one question per file and join the answers. Both work. A keeps one question per call, as every other tool asks, and keeps the patch format in the engine, which already names `apply_patch` in `EDIT_TOOLS`. I pick A, the simpler one.

## User's perspective

An agent on Codex or Antigravity has a write refused with the same message an agent on Claude Code reads. Nothing else changes.

## UX

The person's agent on Codex adds a file with an em dash. Today it lands. After this ships, Codex shows the refusal under the call:

```text
Edit to README.md refused. Fix every error, then edit again.

  1  error  global/block-em-dashes  An em dash joins two ideas in one sentence.
```

UX.md does not change: "Watch an agent break a rule there" already says each Harness shows the same refusal. The Architect neither asked for nor approved a UX change, and this design makes none.

## Architecture

Before and after, a Codex or Antigravity write runs from the Harness through `rulebook hook` to the server and `checkEdit`. The change is inside two functions.

- `claude_tool` (`cli/src/hook/events.rs`) reads `Content` with the write names, `Target` with the old-text names, and `Replacement` with the new-text names.
- `checkEdit` (`engine/src/edit.ts`) reads an `apply_patch` as a list of files. An added file's text is its `+` lines. An updated file's text is its text today with each hunk replaced. A deleted file is not checked. It checks each file as a `Write` of that text and joins the findings into one answer, so the refusal names each file.
- `editRoot` keeps the first file's project, because a patch from one agent writes in one project.

No check, data, file, or Decision is added or moved.

### Breadboard

None.

## rulebook, `.`

### Capabilities

No line changes. This one becomes true for Codex and Antigravity: "A developer can use the same rules in every agent harness rulebook hooks."

- An agent can read every rule that covers a file before it writes that file.
- An agent can have its write refused, with the line it broke, before the file changes.
- An agent can hear which other files its PHP# write breaks.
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
### Precedent

ESLint, with the deviations in `Precedent.md`, unchanged.

### API

No call changes.

- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, `references`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.
### Depends on

- [cmod](https://github.com/heyJordanParker/cmod): the mod runtime, the Board's writes, and `parseShell`, all from `@cmodjs/core`.
## Related work

Decisions: `docs/architecture/decisions/0001-hooks-ask-a-resident-server.md`, which the hook keeps.
Designs: the PHP# rewrite of rulebook replaces this hook and engine, and lists this `apply_patch` fault. This fix serves users of the current program until it ships.
Other projects: none.

## Overlaps

None.

## Verification

- `cargo test` in `cli/`: Antigravity `write_file` with `Path` and `Content`, and `edit_file` with `Target` and `Replacement`, become a `Write` and an `Edit` with their text.
- `bun run test engine/tests/edit.test.ts`: an `apply_patch` that adds one file and updates another is refused for a rule each breaks, and a patch that breaks none passes.

## Done when

- `rulebook hook PreToolUse --harness codex` refuses an `apply_patch` that adds an em dash to `README.md`, and one that updates a line to hold one.
- `rulebook hook PreToolUse --harness antigravity` refuses a `write_file` with `Path` and `Content` that holds an em dash, and an `edit_file` with `Target` and `Replacement` that adds one.

## Revisions

- Rev 1: first revision.
