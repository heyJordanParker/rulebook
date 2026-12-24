# rulebook spends no more time on Intel Macs

## Request

> why the fuck would we run INTEL mac jobs? we don't care about intel macs & we don't want to waste time supporting those. That's retarded.
> <cite>Jordan, 12-07, about cmod</cite>

- "why the fuck would we run INTEL mac jobs?": no job has run on one since rulebook's checks and releases moved to Linux.
- "we don't care about intel macs & we don't want to waste time supporting those": a release stops building, shipping, and promising a program for them.

## Related requests

> why do we even need a macos job in CI when we develop on a mac? is this practical? we're wasting a ton of time waiting of CI & I don't see any practical benefit from that.
> <cite>Jordan, 12-07</cite>

> get rid of it
> and don't recommend me stuff like that - do it; you own this
> <cite>Jordan, 12-07</cite>

## Problem

rulebook's orchestrator releases rulebook, and every release builds, uploads, and lists a program for Intel Macs. The program of 0.18.7 is 152 MB, a quarter of the release's programs. Nobody runs it before it ships, yet the installation guide promises it works. Each release's Intel Mac file has 1 or 2 downloads, about the same as each Linux file, so nothing shows that a person uses it.

## Why

A release spends its time only on computers rulebook supports, and the guide promises only programs somebody ran.

## Goal

none

## Current state

A release holds four programs. `cmod install` and Homebrew install rulebook on an Intel Mac.

## Solution

A release holds three programs: Macs with Apple silicon, Linux on arm64, and Linux on x64. The installation guide says that Intel Macs are not supported, and Homebrew refuses one with the reason.

## User's perspective

- **On a Mac with Apple silicon, or on Linux:** nothing changes.
- **On an Intel Mac:** a new install is refused with the reason. A rulebook installed there keeps running, and gets no newer version.

## UX

A developer on an Intel Mac runs `brew install heyJordanParker/rulebook/rulebook`. Homebrew answers "The arm64 architecture is required for this software." With cmod, `cmod setup`, the installer, and `cmod update` say that cmod runs on Macs with Apple silicon.

No `UX.md` changes.

## Architecture

```text
cmod publish                 names the machines a mod runs on: 3, was 4
  cargo xtask dist           builds rulebook for each named machine
    engine/build.ts          builds the engine for each named machine
  GitHub release             3 programs, SHA256SUMS
scripts/update-formula.sh    writes the 3 checksums into the formula
  Formula/rulebook.rb        Apple silicon, Linux arm64, Linux x64
```

1. It copies cmod's own release, which dropped Intel Macs the same way.
2. That Precedent holds for the whole release. ESLint, rulebook's Precedent, ships no programs, so it decides nothing here.
3. The work needs one fact, the machines rulebook runs on. `cmod publish` holds it, and hands it to the build in `CMOD_MACHINES`.
4. Today's Architecture supports it. Each list loses one line.
5. No call changes.

A release waits for its build. In the 0.18.7 release, `cmod publish` built and uploaded four programs in 5 minutes 55 seconds. This change takes one of the four away and adds nothing.

**The order with cmod:** the released cmod still asks each mod for an Intel Mac program, and `cargo xtask dist` then refuses. cmod's `main` already asks for three. So the first rulebook release that holds this change comes after cmod's next release. Finished work that ships before then leaves this commit out.

The Decision it adds, `0026-a-mac-runs-rulebook-only-on-apple-silicon.md`:

> Each release builds the `rulebook` program once for every kind of computer, and Jordan does not want time spent on Intel Macs. rulebook runs on Macs with Apple silicon, and on Linux on arm64 and x64. It rejects Intel Macs, as cmod does, because each release would build, ship, and promise a program nobody checks.

## rulebook, `.`

### Capabilities

No line changes, and the file names no computer:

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

### Precedent

ESLint, as `Precedent.md` says. No deviation is added.

### API

No call changes:

- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.

### Depends on

- cmod, whose `publish` names the three machines
- Homebrew, whose `depends_on arch: :arm64` refuses an Intel Mac

## Related work

- `docs/architecture/decisions/0025-no-workflow-runs-on-a-mac.md` took the Intel Mac out of the checks. This takes it out of the releases.
- cmod's Decision 0007, "A Mac runs cmod only on Apple silicon", is what lets a mod ship three programs.

## Overlaps

none. cmod owns which machines a mod can run on, and rulebook builds the ones it names.

## Plan

1. `cli/xtask`, `engine/build.ts`, and `release.yml` lose the Intel Mac.
2. The formula and `scripts/update-formula.sh` name three programs.
3. The installation guide, the releasing guide, and the changelog say so.

## Verification

1. On Linux, `cargo xtask dist` writes exactly `rulebook-darwin-arm64`, `rulebook-linux-arm64`, and `rulebook-linux-x64`, and refuses `CMOD_MACHINES=darwin-x64`.
2. Each of the three runs on its own kind of computer, and refuses `git stash` under a rule that forbids it.
3. Homebrew loads the formula as an Apple silicon Mac and both kinds of Linux, and refuses it as an Intel Mac.
4. `scripts/update-formula.sh` writes the right checksum for each program from a list of three.

## Done when

- `cargo xtask dist` builds three programs, and each runs.
- `brew install` on an Intel Mac says that the arm64 architecture is required.
- `git grep -nE "darwin-x64|x86_64-apple" -- .github cli engine scripts Formula docs/installation.md docs/releasing.md ':!*.lock'` prints nothing.

## Revisions

1. The first design.
