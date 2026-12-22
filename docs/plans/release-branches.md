# A version is released from its own branch

Board thread th_tjvhqbyg533o. The flow it serves is the accepted design of th_7wrxokhn4x22, in dotfiles.

## Problem

rulebook's orchestrator releases each fix that every agent and everyone who runs rulebook gets. GitHub releases rulebook only from what is pushed to `main`, and work is pushed there before it is checked. Each version therefore ships unchecked work, or holds a finished fix back until everything else is done.

Source: the accepted design of th_7wrxokhn4x22, from Jordan in th_2k3r5e42hgiz-3iy7pj on checks that run after a release.

## rulebook

### Capabilities

No line of `Capabilities.md` changes. It lists what rulebook does for its users, and this changes how rulebook is released.

### Precedent

rulebook copies ESLint, and that stays. Its branches follow GitLab Flow, as `collaboration.md` says for every project, and this adds GitLab Flow's release branches. Deviation: none new.

### API changes

None in `Module.md`. `.github/workflows/release.yml`:

```diff
- runs on each push to `main`
+ runs on each push to a `release-*` branch
- leaves the release to `main`'s run when `main` has another version or other workflows
+ fails when the branch is not named `release-<its version>`, or npm has a newer version
+ also type-checks the engine and runs clippy, because CI never saw the picked commits together
- commits the formula to `main` before npm has the package
+ after npm, commits `marketplace.json` and the formula to `main` in one commit
```

### Depends on

Nothing new. `cmod publish` pushes to the branch it runs on, so it needs no change.

## Overlaps

None. The shared check decides whether a version may go out. This workflow only sends it.

## UX changes

None.

## Architecture

1. **One Precedent?** Yes, GitLab Flow for branches.
2. **Does it still hold?** Yes. `main` is the development branch, `release` holds what Users run, and `release-<version>` holds one version.
3. **What does the work need?** The last version, which is a tag, and the finished commits, which the branch holds. Git stores both.
4. **Does today's Architecture support it?** No, because `main` is both where work collects and what a release is built from. This separates the two.

| Requirement | From `main` and `release-*` | From `release-*` only | `cmod publish` on the Mac |
| --- | :-: | :-: | :-: |
| A finished fix goes out alone | ✅ | ✅ | ✅ |
| One way to release | ❌ | ✅ | ✅ |
| npm gets the package with provenance | ✅ | ✅ | ❌ |

The second is selected. When everything on `main` is finished, the same steps release it all.

**To release:** branch `release-<version>` from the last version's tag, and cherry-pick each finished thread's commits, oldest first. Raise the three versions, with the CHANGELOG.md section, in one last commit, and push the branch. That last commit then goes to `main` with the next push there.

**Users get the version last.** Claude Code and Homebrew read the newest version from `main`. The last step takes `marketplace.json` from the version's tag, and runs `scripts/update-formula.sh` on `main`'s own formula, so a formula change on `main` stays. The deploy key pushes both past `main`'s ruleset, as today. When another push reaches `main` first, the step rebases and pushes again.

**A run that starts again finishes the release.** It now counts the GitHub release as done by the tag `rulebook--v<version>`. `cmod publish` pushes that tag after the release has its files, and the tag `v<version>` before. So `main` never lists a version without files.

**The workflow comparison goes.** GitHub refuses a tag only when no branch's newest commit holds the same workflow files, which cmod-claude-code showed in th_nupdznt3u7ex. A release branch holds its own. An unfinished workflow change on `main` neither ships nor holds a fix.

**The first release branch** starts at 0.18.3, whose workflow knows only `main`, so this work's own commit is picked onto it. It is finished work, and no User installs `.github/`.

**What goes away:** a push to `main` runs nothing. Its commit already passed `ci.yml` on its `land/` branch.

**In the same commit:** `docs/releasing.md`, the release Facts in `.claude/CLAUDE.md`, and Decision 0007, whose formula push now goes to a branch that starts no release.

**Undo:** revert the one commit. `main` then releases again.

## Verification

1. The changed last step ran on GitHub with the deploy key, on a branch cut at 0.18.3 with one finished commit. The stand-in for `main` held an unfinished commit that also changed a workflow, and `cmod publish` was replaced by its commit, its tag, and a draft release. <mark>Passed</mark>, [run 51198605408](https://github.com/heyJordanParker/rulebook/actions/runs/51198605408): the tag held the finished file only, and the stand-in got the listing and the four checksums.
2. The same run again. <mark>Passed</mark>: it pushed nothing, and the push of `marketplace.json` to the release branch started no second run.
3. The version checks on this Mac. <mark>Passed 4/4</mark>: a new version goes on, a released one skips what is done, and an older one and a wrongly named branch fail with the reason.
4. The last step's push after another push reached `main`. <mark>Passed</mark>: both commits are on `main`.
5. Before the push to `main`: `ci.yml` is green on `land/th_tjvhqbyg533o`.
6. The real `cmod publish` and npm run from a release branch with the next finished fix. Nothing on `main` since 0.18.3 changes what Users install, so there is no version to release today.

## Done when

- a finished fix is published from `release-<version>` while `main` holds an unfinished commit
- `git merge-base --is-ancestor <unfinished commit> v<version>` fails, and `git ls-tree v<version>` lacks that commit's change
- `marketplace.json` and `Formula/rulebook.rb` on `main` name the version, and `bun pm view @cmodjs/rulebook version` prints it
- a push to `main` starts no Release run

## Revisions

1. The first design.
