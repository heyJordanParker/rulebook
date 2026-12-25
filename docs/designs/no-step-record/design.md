# The end of a long session's turn is as fast for rulebook's server as a new session's

## Request

Jordan posted no request for this. It comes from the review of what slows rulebook down, which found the record this design stops.

## Related requests

> I'm thinking we definitely need a cli app in rust like tracer, all the "this feels like complete software" details, and all the  checking capabilities of ratchet
> <cite>Jordan, 2026-11-29</cite>

`finish` is one of ratchet's checks, so it stays. It works as today for a project that turns such a rule on.

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03</cite>

This makes one answer of the running server near instant again.

## Problem

An agent ends its turn and waits for rulebook to check its reply. One part of that wait grows with every command the agent ran before. On 2026-12-25 the server took 1.1 to 2.2 seconds for Dent's longest session, 0.8 to 1.4 for PHP#'s, and 0.7 to 1.1 for cmod's, when it was asked with no reply. A new session in the same folders mostly waited under 0.1.

Every other agent in that project waits too, because they share one worker, and it answers nothing while it reads. A refused call waits the same way. In the day before, 993 of 1,845 refusals went to the 23 sessions with the largest records.

This is the smaller part of the wait at a turn's end, and the only part that grows. Every session waits about 4 seconds there, whatever its length, and most of that is one rule of dotfiles. The table under Architecture has both.

### Cause

rulebook writes each edit and each shell command of a session into one file, and reads the whole file at each turn's end and at each refusal. Dent's longest session has 40 MB. Only a `finish` rule needs the steps, and none is on in rulebook, Dent, cmod, constructor, PHP#, or oneclaude.

The end of a turn was asked of the running server ten times each, in turn, for that session in Dent's folder:

- With it taken away, on a copy that holds only the session's refusals: 1 to 3 ms, and once 74.
- With it back, on a whole copy: 364 to 1,213 ms.

## Why

The agents that work longest wait for a record nobody reads, and they hold up every other agent of their project meanwhile.

## Goal

none

## Current state

- Each agent's edits and commands are written to disk as typed, also what stands in a command by mistake, such as a key. 3,385 files hold 395 MB, and nothing deletes them.
- The count of a session's refusals sits in the same file, among the steps.

## Solution

rulebook writes a session's steps down only where a `finish` rule is on. A session's refusals get a file of their own.

## User's perspective

- An agent no longer waits longer at a turn's end because its session is long.
- What an agent types is no longer kept on disk, except in a project that turns a `finish` rule on.
- A rule author still writes `finish` rules, and they refuse as today.
- "Refused again (attempt 2)" stays.
- The other part of the wait stays until dotfiles' rule is faster.
- They give up one thing: a `finish` rule turned on in the middle of a session knows only the steps from then on.

## UX

**The end of a long day.** Dent's agent answers for the hundredth time. The server reads its few refusals, not its 40 MB of steps, and its reply is refused when it breaks a rule, as today.

**A project with a `finish` rule.** The agent edits `src/a.ts`, runs no test, and ends its turn. It is refused as today.

rulebook has no UX.md.

## Architecture

```text
an agent's session
  each edit and command -> is a finish rule on here?   <- added
                             yes -> sessions/<id>.jsonl, the steps
                             no  -> nothing is written
  the end of a turn     -> the reply's rules
                        -> the finish rules, over the steps, only where one is on
  a refusal             -> refusals/<id>.jsonl, a small file   <- moved out of the steps
```

1. ESLint loads what a rule asks for only when that rule is on. This does the same. No second system joins.
2. ESLint's Precedent holds for the whole system.
3. The work needs two facts: which refusals a session already got, and the steps a `finish` rule reads. Each is stored once, in its own file.
4. Today's file mixes both, so the refusals cannot be read alone. The new files hold one fact each.
5. Each question to the server keeps one action. `record` decides inside whether a step is kept, so no caller has to know.

**The whole wait at a turn's end.** The server was asked four times in turn for each row, in rulebook's folder, with a reply and the session's real record, at a load of 87:

| Rules that checked the reply | The server's answer |
| --- | --- |
| all | 2.1 to 5.6 seconds, and once 30.6 |
| all but `require-stopped-programs-at-turn-end` | 0.13 to 0.24 seconds |

That rule asks `ps` for 36 to 43 programs by their numbers, and `ps` took 1.6 to 2.8 seconds for it. It lives in dotfiles, so dotfiles fixes it in a task of its own. The remaining wait is the way between a session and the server, which cmod is measuring.

**Files.** `sessions/<id>.jsonl` keeps its name and holds steps only. `refusals/<id>.jsonl` is new. The new program does not read refusals out of an old file, so a running session's count of attempts starts at one again. The build deletes the old `sessions` folder on Jordan's computers, and the changelog names it for everyone else.

**Decision added:** `0030-rulebook-records-steps-only-for-a-rule-that-reads-them.md`

> # rulebook records an agent's steps only for a rule that reads them
>
> A `finish` rule reads what an agent did, so rulebook writes the steps down only where one is on. A record of every session's steps grew without end, and every turn's end and refusal that read it got slower.
>
> Rejected: no record and no `finish` rule, because Jordan ordered every check ratchet has.

## rulebook, `.`

### Capabilities

No line changes, and no User loses one.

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

No entry changes, and no key of a rule does.

### Depends on

cmod, as today.

## Related work

- [One server answers every check](../../architecture/decisions/0001-hooks-ask-a-resident-server.md): it is what reads the record.
- [Only the main agent's final reply is checked](../../architecture/decisions/0024-only-the-main-agents-final-reply-is-checked.md): it stays.

## Overlaps

none

## Plan

1. The engine keeps refusals in their own file, and writes a step only where a rule that covers `@finish` is on. A long session's turn ends without reading its steps.
2. The documentation, the Decision, and the changelog follow.
3. Once every session runs the new version, the old folder is deleted on Jordan's computers.

## Verification

- An engine test sends a tool result in a project with no `finish` rule, and finds no file of steps. It goes red today.
- The engine test of the `finish` rule stays as it is, and passes.
- An engine test refuses the same call twice in one session, and the second answer says attempt 2.

## Done when

- The `stop` question for the longest session takes no longer than for a new one, asked in turn in one folder with the same reply.
- `bun run test` passes.

## Revisions

2. `finish` stays, because Jordan ordered every check of ratchet, and the wait ends without its removal. The design now says which part of the wait it ends, and names what causes the rest. Refused in revision 1: it removed an ordered check, and it promised a fast turn's end from the server's part alone.
1. The first design.
