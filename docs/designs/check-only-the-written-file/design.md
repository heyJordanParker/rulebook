# A TypeScript write in Dent is checked in under 350 ms

## Request

> can they be near instant WITHOUT staying runnning?
> <cite>Jordan, 2026-11-03</cite>

- **They** are the type checkers of each project. Nothing stays loaded between two writes, so each check starts from files on disk.

> okay, our checker should, overall, be instant & take less than 350ms
> <cite>Jordan, 2026-12-18, on Dent's checker</cite>

- **Overall** is the whole check of one write: the type check and the lint. A refused write counts too.
- **350 ms** is processor time, because he later asked for every time in processor seconds.

## Related requests

> The POINT of our rules is for them to run on edit. If our rules are SHIT or SLOW, FIX them.

Every type error keeps refusing the write that makes it.

## Problem

An agent that writes a TypeScript file in Dent waits for a check that works 473 ms, the median of 10 writes that pass. In constructor it is 301 ms. Other agents' checks run at the same moment, so the wait on the clock is longer: 1,334 ms in Dent.

## Why

Agents get their answer sooner, and the Mac has more left for the other agents.

## Goal

none

## Current state

At each write rulebook gives Bun the whole project, with the results Bun saved last time. Bun loads about 1,300 of Dent's files and rebuilds what the written file touches. rulebook then keeps only the findings of the written file.

## Root cause

rulebook asks Bun a larger question than the write needs. Decision 0029 made Bun the checker and kept the whole project as its input, because only the whole project showed which files declare types for all others.

- With it taken away: Bun got only the written file and the files that add types for others. In Dent it worked 268 ms in place of 431.
- With it back: 431 ms again, in the same run, on the same files.

## Solution

rulebook gives Bun the written file and the project's own files that add types for others, wherever that is the smaller load. A package's types join once a finding names something the package adds.

## Ways

| What he wants, and what agents have today | The whole project, as today | The written file alone | The written file with packed package types | The written file, or the whole project where that loads fewer files |
| --- | --- | --- | --- | --- |
| Under 350 ms in Dent | no | yes | yes | yes |
| Under 350 ms in constructor | yes | no | yes | yes |
| Nothing stays loaded | yes | yes | yes | yes |
| The same findings in the written file | yes | no | no | yes |

- **The whole project:** Dent's type check worked 431 ms, and the lint adds 43.
- **The written file alone:** constructor's worked 391 ms, because its files import large packages. In Dent, `SelectionBar.tsx` got a false error, because a package adds methods to another one only that file imports.
- **Packed package types:** the same false error, and up to a minute of packing after each install.
- **The last way:** a write in Dent works about 290 ms and one in constructor about 320, lint included. About 4,000 type errors planted in 100 files got the same findings as the whole project.

Fewer threads, Bun's memory settings, a newer Bun, a shorter path to the packages, and a list of files in `tsconfig.json` did not bring Dent under 350 ms.

## User's perspective

- An agent in Dent gets each answer after about 320 ms of work in place of 473.
- It reads the same findings, in the same words.
- An error the write makes in another file is found at the commit, as today.

## UX

An agent edits a component in Dent. The edit passes, or it is refused with the finding and its line, as today. Only the wait is shorter.

UX.md: none.

## Architecture

```text
a TypeScript write
  rulebook reads what it saved for this project
    nothing saved                   -> whole project, and its files are listed
    the file loads more files alone
      than the project does         -> whole project
    else, or the file is new        -> the file, with the project's files that add types   <- new
      no finding                    -> the write passes
      a finding, after an install
        or a commit                 -> whole project, and its files are listed again
      a finding that names what
        a left-out package adds     -> the file once more, with that package's types
      a finding                     -> the write is refused
```

**What rulebook saves**, in `known.json` and `read.json` beside Bun's saved results, in its state folder:

- the project's files, and which project and package files add types for others
- how many files the last checks of the whole project loaded, and how many each file loaded alone
- which packages' types a file turned out to need
- the change times of `tsconfig.json`, `package.json`, the lockfile, `node_modules`, and git's log of `HEAD`

`engine/src/known-types.ts` alone writes them. They are deleted with Bun's saved results once the project's folder is gone.

**A file it has not checked yet** takes the median of the files it knows. A new file is checked alone, because a new file makes Bun load the whole project again.

**A file adds types for others** when it has `declare global` or `declare module`, or is a declaration file with no import or export. Bun lists the files, and `--listFiles` makes it load all of them again, so rulebook asks for the list only where a finding may rest on an old one.

**A package's types stay out until they matter.** Beside every file they brought 440 more files, which most files of Dent never use. A finding that misses `setTextAlign` names it, and the package that adds it is then checked with the file, now and at each later write of that file.

**A missed error reaches the commit at the latest,** because the commit checks the whole project.

1. The design copies TypeScript's own `tsserver`, which reports the errors of the open file alone and leaves the other files to a project check. ESLint stays the Module's Precedent.
2. ESLint's Precedent holds. That the checker comes with rulebook is a deviation it lists.
3. The work needs three facts: the written text, the files it reaches, and the files that add types unseen. Only the third has to be saved.
4. Today's Architecture supports it. Today's path for a project with a broken file already checks named files alone.
5. No call changes.

**Decision it adds**, `0031-a-write-checks-its-file-alone.md`:

> Jordan wants a write checked in under 350 ms, and nothing may stay loaded between two writes. So Bun checks the written file with what it imports and the types the project adds for every file. It checks the whole project only where that loads fewer files. A type that only a package adds joins once a finding names something the package adds, and a commit still checks everything.
>
> In Dent the median write works for about 290 ms, and the whole project works for 508. In constructor a file loads about 1,900 files alone and the whole project about 1,000, so the whole project stays the check there.
>
> Rejected:
>
> - The whole project at every write, for its work in Dent.
> - Every package that adds types beside each file, because 440 files then load that most files never need.
> - Each package's types packed into one file, because packing takes a minute after each install.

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

Decisions:

- [Bun checks JavaScript and TypeScript](../../architecture/decisions/0029-bun-checks-javascript-and-typescript.md): it stays the only checker, and still answers for the whole project at a commit.

Designs:

- [One rulebook process](../one-process/design.md): nothing stays loaded, as it decided.

Other projects: none

## Overlaps

none

## Verification

- `bun run test engine/tests/bun.test.ts`: a write whose types come from a package only another file imports passes. So does a write that uses a global another file declares. A wrong type in a new file outside `include` gives no finding, and one inside it is refused. A new global declared by a pulled file is known at the next write.
- Each planted mistake in 15 files of Dent and 15 of constructor gives the same findings through `rulebook check --stdin-file-path` on the old and the new build.
- The full suite works no longer than on `main`.

## Done when

- The median of writes to files agents changed in the last two weeks is under 350 ms, for a write that passes and for one that is refused, in Dent and in constructor.
- A new file in constructor works less than on `main`. It stays over 350 ms, because one new file loads about 1,900 files of the packages it imports.
- The agent waits no longer on the clock than with `main`, in a run of both builds in turn.

## Revisions

3. The build showed three faults. Listing the project's files doubled a check, so it is rare. Every package's types beside each file cost 45 ms, so they join only when a finding names them. A new file made Bun load the whole project, so it is checked alone.
2. The Precedent and the wait are stated as measured.
1. The first design.
