# The end of a long session's turn is as fast as a new session's

## Request

Jordan posted no request for this. It comes from the review of what slows rulebook down, which found the record this design deletes.

## Related requests

> I'm thinking we definitely need a cli app in rust like tracer, all the "this feels like complete software" details, and all the  checking capabilities of ratchet
> <cite>Jordan, 2026-11-29</cite>

`finish` is one of ratchet's checks, and rulebook got it with this order. So it goes only with his yes. ratchet's other checks stay.

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03</cite>

This makes one answer of the running server near instant again.

## Problem

An agent ends its turn and waits for rulebook to check its reply. The wait grows with every command the agent ran before. On 2026-12-25 the server took 1.1 to 2.2 seconds for Dent's longest session, 0.8 to 1.4 for PHP#'s, and 0.7 to 1.1 for cmod's. A new session in the same folders mostly waited under 0.1.

Every other agent in that project waits too, because they share one worker, and it answers nothing while it reads. A refused call waits the same way. In the day before, 993 of 1,845 refusals went to the 23 sessions with the largest records.

### Cause

rulebook writes each edit and each shell command of a session into one file, and reads the whole file at each turn's end and at each refusal. Dent's longest session has 40 MB. Only a `finish` rule needs the record, and no project has one.

The end of a turn was asked of the running server ten times each, in turn, for that session in Dent's folder:

- With it taken away, on a copy that holds only the session's refusals: 1 to 3 ms, and once 74.
- With it back, on a whole copy: 364 to 1,213 ms.

## Why

The agents that work longest wait most, and they hold up every other agent of their project.

## Goal

none

## Current state

- Each agent's edits and commands are written to disk as typed, also what stands in a command by mistake, such as a key. 3,385 files hold 395 MB, and nothing deletes them.
- A rule author can write a `finish` rule. No project of ours has one, and the log of refusals holds none by such a rule since 2026-11-29.

## Solution

The `finish` check goes, and the record of steps with it. rulebook keeps only what each session was refused.

## User's perspective

- An agent's turn ends as fast after a day of work as after one command.
- What an agent types is no longer kept on disk by rulebook.
- In a harness hooked by `rulebook init`, rulebook no longer starts after each tool call. It starts before the call, and at the turn's end.
- "Refused again (attempt 2)" stays.
- A rule author gives up `finish`: a rule that refuses a turn's end when no test ran after the last edit. No rule kind replaces it. Whether anyone outside our projects uses it is unknown.

## UX

**The end of a long day.** Dent's agent answers for the hundredth time. Its reply is checked in milliseconds, and refused when it breaks a rule, as today.

**A project with a `finish` rule.** The rule fails to load, and every other rule keeps checking:

```text
rules/require-tests.yml: rulebook does not read the key "finish".
```

rulebook has no UX.md.

## Architecture

```text
an agent's session
  each edit and command -> the record of steps      <- deleted
  the end of a turn     -> the reply's rules
                        -> the finish rules, over the whole record   <- deleted
  a refusal             -> the session's refusals, a small file
```

1. ESLint has no rule about the order of an author's commands, so a part that was ours alone goes.
2. ESLint's Precedent holds, with one deviation less in what it covers.
3. The work needs one fact: which refusals a session already got. It is stored once, in `refusals/<session>.jsonl`.
4. Today's file mixes that fact with the steps. The new file holds only the fact.
5. Each question to the server keeps one action. `record` goes.

**The wait.** The end of a turn takes the server 1 to 3 ms for the longest session, by the run above. The rest of an agent's wait there is the way from its session to the server, which this does not change.

**What else was weighed.** Writing the record only where a `finish` rule is on ends the wait as well, and keeps the check. It also keeps four parts for a rule nobody wrote: the question, the record, the parser of test output, and a hook after each tool in every harness.

**Files.** The new program neither reads nor deletes the old `sessions` folder. The build deletes it on Jordan's computers, and the changelog names it for everyone else. A running session's count of attempts starts at one again.

**Decision added:** `0030-rulebook-keeps-no-record-of-an-agents-steps.md`

> # rulebook keeps no record of what an agent did
>
> A rule checks what an agent is about to write, run, or say. rulebook keeps only the refusals, because a record of every step grew with each session, and every check that read it got slower.
>
> Rejected: a rule over the order of an agent's steps, such as tests after the last edit, because no project ever wrote one.

## rulebook, `.`

### Capabilities

No line changes, because no line named the `finish` check.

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

No entry changes. Inside a `.yml` rule the key `finish` goes, and so does the message `@finish`:

```diff
 - `rule`
 - `command`
 - `regex`
- - `finish`
 - no check: refuses every agent write to its files
```

### Depends on

cmod, as today.

## Related work

- [One server answers every check](../../architecture/decisions/0001-hooks-ask-a-resident-server.md): it is what reads the record today.
- [Only the main agent's final reply is checked](../../architecture/decisions/0024-only-the-main-agents-final-reply-is-checked.md): it stays, and becomes all that a turn's end checks.

## Overlaps

none

## Plan

1. The engine drops the check, the question, and the record, and keeps refusals in their own file. The mod stops sending each tool result.
2. `rulebook init` writes no hook that runs after a tool. An older hook still gets an empty answer until `init` runs again.
3. The documentation, the write-rule Skill, the Decision, and the changelog follow.
4. Once every session runs the new version, the old folder is deleted on Jordan's computers.

## Verification

- An engine test refuses the same call twice in one session, and the second answer says attempt 2. A tool result leaves no file.
- A mod test ends a turn and sends no tool result to the server.
- A program test runs `rulebook init` for each harness, and finds no hook after a tool.

## Done when

- The `stop` question for a session that made 100,000 calls takes no longer than for a new one, asked in turn in one folder.
- `bun run test` passes.

## Revisions

1. The first design.
