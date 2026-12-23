# CI and releases run on Linux, and the Mac tests run on the Mac

Thread: #th_osi7gnu3itcp. System work, with no change to a Capability, the UX, or the money. It replaces the design of #th_ahapndud6ckc.

## Problem

rulebook's orchestrator waits for a Mac from GitHub on each push and each release. On 12-22 and 12-23 GitHub had no arm64 Mac free, so runs ended after 15 minutes with no test run. The answer then was GitHub's Intel Mac, which Jordan had already refused in cmod:

> why the fuck would we run INTEL mac jobs? we don't care about intel macs & we don't want to waste time supporting those. That's retarded.
> <cite>Jordan, in chat, #time:2026-12-07T22:01Z</cite>

> why do we even need a macos job in CI when we develop on a mac? is this practical? we're wasting a ton of time waiting of CI & I don't see any practical benefit from that.
> <cite>Jordan, in chat, #time:2026-12-07T22:02Z</cite>

> get rid of it
> and don't recommend me stuff like that - do it; you own this
> <cite>Jordan, in chat, #time:2026-12-07T22:03Z</cite>

- **Tests:** nothing in them needs GitHub's Mac. Each push is tested on Jordan's Mac first.
- **Releases:** `cargo xtask dist` refused to build the macOS programs anywhere but on a Mac. That was a limit rulebook set itself. zig, which already builds the Linux programs, builds the macOS ones too.

## .github

### Capabilities

none change. It is how a finished version reaches the people who use it.

### Precedent

cmod's own CI, which did this on Jordan's words. Its tests and releases run on `ubuntu-latest`, no job runs on macOS, and its Mac programs are built on Linux. No deviation.

### API changes

none. The same pushes start the same jobs, and the check `main` requires keeps its name, `test`.

### Depends on

- GitHub's `ubuntu-latest`, in place of `macos-26-intel`
- PHP, Composer, and ShellCheck from that image, in place of the action `shivammathur/setup-php` and a pinned download
- Ruff from `pipx`, in place of a pinned download

## cli

### Capabilities

none change.

### Precedent

ESLint, as Precedent.md says. No deviation is added.

### API changes

none for users. `cargo xtask dist` also builds the macOS programs on Linux.

### Depends on

zig and `cargo-zigbuild`, as today. A Mac still builds its own program with Apple's compiler, so `cmod link` needs neither.

## Overlaps

none.

## UX changes

none.

## Architecture

1. It copies cmod's CI.
2. That Precedent holds for the whole of `.github`.
3. The work needs one machine that builds every program and runs the tests. Linux does both.
4. Today's Architecture supports it once `cargo xtask dist` drops its own refusal.
5. No call changes.

The change:

- `ci.yml` and `release.yml` will run on `ubuntu-latest`.
- `cli/xtask` will build with zig every program the machine's own compiler does not build.
- `rerun-lost-runner.yml` goes. It started a job again when GitHub had no Mac.
- Decision 0025 will record that no workflow runs on a Mac, and why.

What it costs:

- **Two tests stop running on GitHub.** They bound the server's memory with a Mac's own counter, so they already skip on Linux. `bun run test` runs them on the Mac before each push.
- **CI gets faster.** The `test` job took 3 minutes 24 seconds on the Intel Mac and 43 seconds on Linux.

Still open, on its own thread: each release keeps building a program for Intel Macs until `cmod publish` lets a mod leave out only those. That is #th_pk35xn2pfl4f, which waits on cmod's #th_lup6zwd7vliz.

Rejected:

- An arm64 Mac from GitHub: he asked why a project built on a Mac needs one, and nothing in rulebook does.
- A release built by hand on a Mac: npm's provenance needs a release GitHub built.

## Verification

1. The suite passes on Linux: [run 51461331480](https://github.com/heyJordanParker/rulebook/actions/runs/51461331480) ran 257 tests, 255 passed, and only the two memory tests skipped.
2. The full suite passes on the Mac, with no test skipped.
3. The arm64 Mac program built on Linux passes `codesign -v` on Jordan's Mac, prints its version, and refuses a command a rule forbids.
4. A trial runs the release's own steps on Linux up to `cmod publish --dry-run`, and publishes nothing.
5. The next release publishes from Linux, on that release's own thread.

## Done when

- `git grep -i macos- .github` prints nothing.
- A push to a `land/` branch passes `test` on Linux.
- The Mac program from a Linux release trial runs on Jordan's Mac.

## Revisions

1. The first design.
