# CI and releases run on GitHub's Intel Mac, and start again when GitHub loses it

Thread: #th_ahapndud6ckc. System work, with no change to a Capability, the UX, or the money.

## Problem

rulebook's orchestrator puts a commit on `main` only after its `test` job passes, and a release publishes from the `release` job. Both ask for `macos-latest`, an arm64 Mac. GitHub often has none free. It then ends the job after 15 minutes with "The job was not acquired by Runner of type hosted", and the orchestrator starts it again by hand.

- [The results change](https://github.com/heyJordanParker/rulebook/actions/runs/51263350701) lost two attempts this way since #time:2026-12-23T06:11Z. It still waits, and two finished fixes wait behind it.
- [The roles change](https://github.com/heyJordanParker/rulebook/actions/runs/51219075927) lost two attempts the same night.
- [The 0.18.2 release](https://github.com/heyJordanParker/rulebook/actions/runs/51106753153) lost its first attempt on 12-22, and so did three other release runs that week.

**The cause: both jobs wait for the one kind of Mac GitHub runs out of.** At #time:2026-12-23T06:48Z three jobs asked for GitHub's Intel Mac instead, and each started within four minutes. An arm64 job asked for two minutes before them was still waiting at #time:2026-12-23T06:59Z.

An earlier trial on the Intel Mac failed for another reason. Homebrew has no built PHP for it, and compiled PHP until the 30 minutes ran out.

## .github

### Capabilities

none change. It is how a finished version reaches the people who use it.

### Precedent

oneclaude's CI, which Jarvis accepted in #th_dbb72yrmand3 and which runs there now. It names GitHub's `macos-26-intel` runner, takes zig from `mlugg/setup-zig`, and starts a lost job again with Databricks' [rerun-lost-runner.yml](https://github.com/databricks/cli/blob/main/.github/workflows/rerun-lost-runner.yml).

Two deviations:

- The restart also covers `Release`, because 0.18.2 lost its Mac there.
- The linters come from one composite action, GitHub's way to share steps, because rulebook's tests need PHP, Composer, Pint, Ruff, and ShellCheck in both workflows. oneclaude needs none of them.

### API changes

none. The same pushes start the same jobs, and the check `main` requires keeps its name, `test`.

### Depends on

- GitHub's hosted runners, as today
- New: the actions `shivammathur/setup-php` and `mlugg/setup-zig`, each pinned to a commit, in place of Homebrew's PHP and zig
- New: the built programs Ruff and ShellCheck publish on GitHub, each at one version, in place of Homebrew's

## Overlaps

none.

## UX changes

none.

## Architecture

1. It copies oneclaude's CI.
2. That Precedent holds for the whole of `.github`.
3. The work needs one Mac, because only a Mac builds the macOS programs. `cargo xtask dist` builds all four programs from any one Mac, so the Mac's own processor does not matter.
4. Today's Architecture supports that. Only the runner's name and Homebrew tie the jobs to arm64.

The change, on [commit 97cff9c](https://github.com/heyJordanParker/rulebook/commit/97cff9c):

- `ci.yml` and `release.yml` will run on `macos-26-intel`. The `test` job's limit goes from 30 minutes to 20, because a lost Mac costs the whole limit and the job takes about 6.
- `.github/actions/linters/action.yml` will install the linters for both, in about 20 seconds.
- `release.yml` will take zig from its action, and keep zig's cache out of the checkout, where `cmod publish` refuses it.
- `rerun-lost-runner.yml` will start `CI` or `Release` again, at most twice, only when GitHub gave the job no Mac or lost it. It never starts a job again after a failed step or a person's cancel. A release that starts again skips each part already published, as it does today.

What it costs:

- **CI's tests run on Intel.** The orchestrator still runs them on an arm64 Mac before each push.
- **Ruff and ShellCheck stay at one version until someone raises it.** Homebrew gave the newest.
- **A release takes longer.** The trial release took 13 minutes, 5 and a half of them to build the four programs. The 0.18.4 release took 11 minutes in all on the arm64 Mac. The job may run for 45.
- **GitHub will retire its Intel Macs.** The jobs then need another runner name.

Rejected:

- Linux: Apple's compiler does not run there, and the tests would no longer run on the system rulebook's users have.
- A larger or self-hosted Mac: money, or upkeep.
- Only the restart, on arm64: it lost two attempts in a row twice in one night.

## Verification

1. `bun test`, the type check, clippy, and the Rust tests pass on the Intel Mac. [Run 51269448792](https://github.com/heyJordanParker/rulebook/actions/runs/51269448792) passed all of them in under 5 minutes, 251 tests with none skipped.
2. The push to `land/th_ahapndud6ckc` passes `test` with the final workflow.
3. A trial runs the release job's own steps on the Intel Mac, up to `cmod publish --dry-run`, and publishes nothing. The arm64 program it builds then runs on an arm64 Mac.
4. The restart workflow's script, with its last line only printing, decides right on rulebook's own runs: done on 18 attempts. It restarts the 10 that got no Mac, and leaves the 2 that passed, the 3 with a failed step, the 2 cancelled by hand, and the 1 that ran out of time on a live Mac.
5. The next release publishes from the Intel Mac, on that release's own thread.

## Done when

- A push to a `land/` branch finishes its `test` job with no attempt started by hand while GitHub has no arm64 Mac free, and every check that runs today still runs.

## Revisions

1. The first design.
2. The costs name a release's measured time, as Jarvis asked on revision 1.
