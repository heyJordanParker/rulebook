# An edit that adds a name first lands, and a commit that leaves it unused is refused

## Request

Jordan posted no request for this. Dent's orchestrator filed it for a builder who hit it:

> In one day 250 of 905 refused calls in Dent were such halves of a change: 192 edits named something not there yet, and 91 held something not used yet, some of them both.

An agent writes the import first, as rulebook tells it to, and the edit lands.

## Related requests

> No. That's stupid. The POINT of our rules is for them to run on edit. If our rules are SHIT or SLOW, FIX them.
> <cite>Jordan, 2026-12-03</cite>

Every type error that shows a mistake keeps refusing the edit, a missing name included. An import that nothing uses yet is no mistake while the change is half written, so refusing it is the rule that is wrong.

> this looks like a hack not solving the root cause?
> <cite>Jordan, 2026-12-25, on a design in which rulebook kept a list of PHP# errors and turned them into warnings</cite>

rulebook turns no error of Bun into a warning here. It asks Bun's type check a different question, with TypeScript's own two settings.

## Problem

An agent changes one TypeScript file in two edits. rulebook tells it to add the import first, and then refuses that edit, because nothing uses the import yet. In the other order the edit is refused for a missing name. So no order of two edits is allowed, and the agent has to send the whole change as one.

On 26 December the file `tests/lib/spec-tenant.ts` of Dent was refused at 06:35:09 UTC for a missing name, and one second later for an unused one.

A commit has the opposite fault. In a project where a lint rule only warns of an unused name, a commit that leaves one passes, also when the project's `tsconfig.json` forbids it.

### Cause

1. An edit that adds only an import is refused with `TS6133`, "declared but its value is never read". `noUnusedLocals` in Dent's `tsconfig.json` makes that an error, and the lint rule for unused names is off outside `admin/`.
2. rulebook asks Bun to check the types of an edit with the same settings as a finished program. Whether a name is used can only be known once the change is finished.
3. rulebook hid this. Where a lint rule warns of the same name on the same line, it drops the type check's error. So one import of one name lands in a project with the lint rule on, and an import over several lines is refused there too. The same line of code lets an unused name through a commit.

**Root cause:** rulebook has the type check judge a half-written change as a finished program, and lets a lint warning answer for it.

**Also causes:** the commit that passes with an unused name. PHP#'s check of an unsaved text has the same fault, and PHP# changes it in its own project.

**Proof:** in a project with Dent's settings, each of an import, an import over several lines, a type import, and a constant is refused on today's code. With the two settings off for an edit, each lands. An edit with a missing name is refused by both.

**Decided by:** rulebook's orchestrator

## Why

An agent spends its rounds on the work, not on sending a correct change again.

## Goal

none

## Current state

- An edit that adds a name before its use is refused where no lint rule warns of the name, and where the import stands on several lines.
- A commit that leaves a name unused is refused where no lint rule warns of it, and passes where one does.

## Solution

1. **An edit** is type checked with `noUnusedLocals` and `noUnusedParameters` off. The project's own lint rule for unused names still runs on it, at the level the project gave it.
2. **A commit, and a check of the whole project,** use the project's `tsconfig.json` as it stands. Where the type check and a lint rule name the same line, the type check's error is the one shown.

## Ways

| What has to be true | Two settings off for an edit | The error becomes a warning | The agent sends one edit |
| --- | --- | --- | --- |
| An edit that adds only an import lands | yes | yes | no |
| An edit that uses a missing name is refused | yes | yes | yes |
| A commit that leaves a name unused is refused | yes | yes | yes |
| rulebook changes the level of no checker's error | yes | no | yes |

The second way keeps a list of seven TypeScript errors and lowers them, which is what Jordan called a hack for PHP#. The third is what agents are left with today.

## User's perspective

- An agent adds the import, then the code that uses it, and both edits land.
- An agent that uses a name before it exists is refused, as today.
- An agent can't commit a name nothing uses, in every project whose `tsconfig.json` forbids it.
- In a folder whose lint rule for unused names is off, an agent hears of an unused name at the commit, no longer at the edit.

## UX

none

## Architecture

```diff
 an edit
 ├── bun lint, with the project's settings
-└── bun check, with the project's settings
+└── bun check, with the project's settings and unused names left out

 a commit
 ├── bun lint, with the project's settings
 └── bun check, with the project's settings
-    └── an unused name that lint names too: lint's warning is kept
+    └── an unused name that lint names too: the type check's error is kept
```

**The fault in today's Architecture:** two checkers own unused names on an edit, and the weaker one wins on a commit.

**The five questions**

1. One Precedent, ESLint. TypeScript's own settings carry the change.
2. Yes, with no new deviation.
3. It needs to know whether the text is a finished change. An edit is not, and a commit is. rulebook knows which of the two it checks.
4. Yes, once it tells the type check.
5. Yes. Nothing has to be set.

**No check is added.**

**Decisions:** none. [Bun checks JavaScript and TypeScript](../../architecture/decisions/0029-bun-checks-javascript-and-typescript.md) says that each kind of mistake has one owner, and this makes it so for unused names: lint on an edit, the type check on a commit.

## rulebook, `engine`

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

- Decisions: [0029](../../architecture/decisions/0029-bun-checks-javascript-and-typescript.md), as above.
- Designs: [an agent brings a name in before it uses it](../name-before-import/design.md) told agents the order. It measured that an import alone only warns, which holds only where a lint rule warns of it.
- Other projects: none.

## Overlaps

none

## Verification

- In a project with `noUnusedLocals`, with the lint rule off and with it on, an edit lands that adds an import, an import over several lines, a type import, or a constant.
- The next edit, which uses the import, lands, and an edit that uses a missing name is refused with `TS2304`.
- A commit that leaves an import unused is refused with `TS6133`, also where the lint rule warns.
- Dent and constructor hold no unused name today, so the commit change refuses nothing they have.

## Done when

- `bun run test engine/tests/bun.test.ts` passes with the two new tests, and both fail on today's code.
- `rulebook check --stdin-file-path=tests/lib/spec-tenant.ts` in Dent allows the file with one more import, and refuses it with a missing name.
- `bun run test` passes in the root.

## Revisions

1. The first design.
