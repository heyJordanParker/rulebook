# A finished tool call never waits for the rules to be listed again

## Request

No words of Jordan name this wait. Jarvis found it in the hook times of running sessions.

An agent's tool call has ended, and the agent waits for rulebook before it can go on. In most sessions that takes 7 to 43 milliseconds. In PHP#'s sessions it took 393 and 600 on average. It will take no longer than in the other sessions.

## Related requests

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18</cite>

That is about the check of a write. The wait after a call comes on top of it.

> Shit should be fast & not accumulate.
> <cite>Jordan, 2026-12-26</cite>

## Problem

An agent in PHP# runs a command. Somebody has just changed a rule in the shared rules or in PHP#'s own. The command ends, and the agent stands still for seconds, though its command needs nothing from that rule.

### Cause

1. After each finished call, the mod shows the agent the rules of the files that call read or changed. For that it needs the listing of the project's rules, and after a rule changed it asks the server for a new one and waits for it.
2. In PHP# the server needs 0.45 seconds for a listing with nothing else to do, and the first one after a change took 1.1 to 4.2 seconds. The other projects need 0.01 to 0.1, and 0.1 to 2.6 after a change. All of PHP#'s 0.45 seconds is git, which goes through 62,000 files to find the folders that hold a config.
3. The shared rules changed in 66 commits in three days, and each change makes every open session list its project again.

**Root cause:** the mod treats a listing that is one change old as none at all, so whichever call comes next pays for the new one.

**Also causes:** the wait at an agent's next write after a change. That one stays, because a changed rule has to hold from the next write.

**Proof:** in a test, the server holds back its answer after a rule changed. On the code before, the finished call never ends. With the change below it ends at once, and with the code before put back it hangs again. The records of the slow sessions hold only averages, so no record shows a single stop beside the change that made it.

**Decided by:** rulebook's orchestrator

## Why

An agent never stands still for work that nobody needs yet.

## Goal

none

## Current state

The mod keeps one listing for each session. A change to a config or a rule file throws it away, and the next hook that needs it loads it again. A session that sits idle loads nothing.

## Solution

After a finished call, the mod uses the listing it has, also when a rule has changed since. That call starts the loading of the new one, and does not wait for it.

These still wait for the newest listing, as today:

- the check before a write, a command, or a message
- the start of a session, a subagent, or a new context after a compaction
- the check of a reply and of a Board post

## User's perspective

- An agent goes on at once after a call that ended, in every project.
- A rule that changed is shown at a later finished call or prompt than today, usually the next one. The write it covers is still refused from the moment the rule changed.

## UX

An agent in PHP# runs a command, just after a shared rule changed:

```diff
-The command ends, and the agent waits 1 to 4 seconds.
+The command ends, and the agent goes on.
```

No section of `UX.md` changes.

## Architecture

```diff
 a finished tool call
 └── `show` in `src/mod.tsx`, the rules of the files it read or changed
-    └── waits for the newest listing
+    └── the listing the session has, while a new one loads
```

**The fault in today's Architecture:** two hooks with different needs share one way to get the listing. A check needs the newest rules, and a note about them does not.

**The five questions**

1. One Precedent, ESLint. It has no agent to tell about rules, so this part is the existing deviation "an agent reads each rule's description before it writes".
2. Yes, with no new deviation.
3. It needs one listing kept until the next one arrives.
4. Yes. The listing has one place in the mod.
5. Yes. Nothing has to be set.

**No check is added.**

**The time a finished call takes:** nothing is added.

**Decisions:** none.

## rulebook, `src`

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
 - `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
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

- Decisions: [0009](../../architecture/decisions/0009-rulebook-runs-one-process.md) stays.

## Overlaps

none

## Verification

- A finished call after a rule changed ends while the server still holds back the new listing, and shows the rules of the listing before it.
- A later finished call shows the changed rule, and the server was asked for the listing only once more.
- A session that sits idle after a rule changed still loads nothing.
- After a compaction, an agent still reads the newest rules.

## Done when

- The tests above pass, and the first fails on today's code.
- `bun run test` passes in the root.

## Revisions

1. The first design.
