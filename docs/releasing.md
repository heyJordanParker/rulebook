# Releasing

A push to a `release-<version>` branch publishes that version everywhere: the Claude Code mod, the `rulebook` programs, the npm package `@cmodjs/rulebook`, and the Homebrew formula. The branch is a commit of `main`, which holds only finished work, so a version ships `main` whole. A push to `main` publishes nothing.

## Release

1. Start the release thread's branch from `main`: `git fetch origin && git worktree add -b <thread id> /tmp/<thread id>/build origin/main`.
2. In one commit, raise `version` in `package.json`, `.claude-plugin/plugin.json`, `engine/package.json`, and `cli/Cargo.toml`, run `cargo update --workspace` in `cli/`, and give the `[Unreleased]` section of `CHANGELOG.md` the version.
3. Run the validation round below. Every agent session on every computer checks its writes with the released program, so a broken release refuses, or lets through, every write. A bugfix release goes out as soon as the round passes.
4. Push the branch, and bring it to `main` as any other thread, once its proof is accepted and its CI run is green: `git push origin <thread id>:main`.
5. Release that commit: `git push origin <thread id>:refs/heads/release-0.18.4`.
6. Once the `Release` workflow is green, check the release as the last section says.

## Validation round

Run it in the release's worktree. Each command must pass:

```sh
bun install && bun install --cwd engine && bun run test
cmod check . && cmod publish --dry-run .
export RULEBOOK_ENGINE=$PWD/engine/src/main.ts
cli/.target/debug/rulebook check --command='git status'
! cli/.target/debug/rulebook check --command='git reset --hard'
```

`cmod publish --dry-run .` builds the release without pushing. The last two commands run the built program on this project's own rules: it allows `git status` and refuses `git reset --hard`.

The `Release` workflow runs on Linux, where zig builds the macOS program too. It stops when the four versions differ, the branch is not named after the version, or npm has a newer version, then:

1. Type-checks the engine, and runs `cargo clippy`, `cargo test`, and `cmod check .` once more on the commit it is about to publish.
2. Runs `cmod publish`, which runs `cargo xtask dist` in `cli/` to build `rulebook-darwin-arm64`, `rulebook-linux-arm64`, and `rulebook-linux-x64`, writes `SHA256SUMS`, tags `v<version>`, creates the GitHub release with every file attached, and then tags `rulebook--v<version>`.
3. Publishes `engine/` to npm with provenance.
4. Commits the version's `marketplace.json` and `Formula/rulebook.rb` to `main`, where Claude Code and Homebrew find the newest version. `scripts/update-formula.sh` points the formula at the release's `SHA256SUMS`. The workflow writes the formula itself, because a release its token makes starts no other workflow.

Each step skips what is already done, so running the workflow again finishes a release that stopped partway.

## Point the formula at a release by hand

```sh
gh release download v0.12.0 --pattern SHA256SUMS --dir /tmp/rulebook-release
scripts/update-formula.sh 0.12.0 /tmp/rulebook-release/SHA256SUMS
```

## Check a release

```sh
gh release view v0.12.0
npm view @cmodjs/rulebook version
brew update && brew upgrade rulebook
rulebook --version
```
