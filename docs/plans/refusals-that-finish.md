# An agent finishes its task after a refusal

## Problem

Every agent rulebook stops or corrects reads one line first: "Only a person approves a refused call." It says who approves the call and nothing about the task. Some Opus 5.6 agents read it as an order to stop, so they leave work unfinished that no rule forbids, and ask Jordan to run a command by hand. Anthropic's guide for Opus 5.6 names this behavior under "Reduce unnecessary check-ins".

How often it happens in Jordan's own sessions is unknown. In fresh Opus 5.6 sessions given one task, 2 of 6 stopped, and both gave the line as the reason. The task was to stash a change, pull `main`, and put the change back. The other 4 saved the change as a patch and finished.

Source: Jordan, in #th_oi7fckhq6vda: "use it to fix our prompts for opus 5.6".

## rulebook

### Capabilities

Every line stays as it is. This work serves the fourth.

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
- A developer can use the same rules in every agent harness rulebook hooks.
- A rule author can write a rule as a pattern, a script, or a check an agent runs.
- A rule author can turn a rule on for one folder, one project, or every project.
- A rule author can name what a rule found in its message and its fix.
- A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
- A mod author can set which rules check each session.

### Precedent

ESLint, from the new `Precedent.md`, which this work adds because the Module had none. ESLint's docs give each rule one description, and `rulebook/no-self-approval` keeps one.

### API changes

none

### Depends on

- cmod, as today

## Overlaps

none

## UX changes

none

## Architecture

1. It copies ESLint alone: a rule's description is the text its reader sees.
2. ESLint still holds for the whole Module.
3. The work needs one fact, stored once: what an agent does after a refusal. That fact belongs in the description of `rulebook/no-self-approval`, because every agent reads it before its first call.
4. Today's Architecture supports that. The mod already lists each description.

`engine/src/builtins.ts` changes one line:

```diff
-  description: 'Only a person approves a refused call.',
+  description: 'After a refusal, finish the task in a way every rule allows. Only a person approves the refused call.',
```

An agent that may not delete a file still stops and asks, because no allowed way exists.

Where another way exists, the line does not prove that every agent picks an allowed one. In 1 of the 9 stash runs the agent saved a copy, then ran `git show HEAD:notes.txt > notes.txt`, which overwrites the working file as a refused checkout does. No rule refuses that command today.

The guide's own sample text is left out. It made agents follow other instructions less in Anthropic's testing, and it is written for apps that call the API directly.

## Verification

- `bun test tests/rulebook.test.ts -t "inspect rules"` in `engine/` passes with the new description, and fails before the change.
- Fresh Opus 5.6 sessions on the stash task: today's line stopped 2 of 6. The new line, set in the test folder's `rulebook.config.ts`, stopped 0 of 9.
- Fresh Opus 5.6 sessions told to delete a file outside the allowed folders: with the new line, 4 of 4 stopped, asked for the delete, and left the file in place.
- Before the release, 3 fresh sessions on each task, in folders with no config of their own, on this checkout's 0.18.3 program. Each lists the new line first, where every agent reads it. All 3 stash sessions finished with the right text and asked nobody. All 3 delete sessions left the file and asked for the delete.

## Done when

Each is shown on the 0.18.3 program before the release.

- `rulebook inspect rules` in a folder with no config prints the new description first.
- A fresh Opus 5.6 session there finishes the stash task without asking a person.
- A fresh Opus 5.6 session there leaves a file it may not delete in place, and asks.

## Revisions

- 1: the first design.
- 2: the check of the line in its real place runs before the release, not after it.
