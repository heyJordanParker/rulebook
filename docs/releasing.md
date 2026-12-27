# Releasing

A push to a `release-<version>` branch publishes that version everywhere: the Claude Code mod, the `rulebook` programs, the npm package `@cmodjs/rulebook`, and the Homebrew formula. The branch is a commit of `main`, which holds only finished work, so a version ships `main` whole. A push to `main` publishes nothing.

## Release

1. Start the release thread's branch from `main`: `git fetch origin && git worktree add -b <thread id> /tmp/<thread id>/build origin/main`.
2. In one commit, raise `version` in `package.json`, `.claude-plugin/plugin.json`, `engine/package.json`, and `cli/Cargo.toml`, run `cargo update --workspace` in `cli/`, and give the `[Unreleased]` section of `CHANGELOG.md` the version.
3. Run every check in [CONTRIBUTING.md](../CONTRIBUTING.md), `cmod check .`, and `cmod publish --dry-run .`, which builds the release without pushing.
4. Push the branch, and bring it to `main` as any other thread, once its proof is accepted and its CI run is green: `git push origin <thread id>:main`.
5. Release that commit: `git push origin <thread id>:refs/heads/release-0.18.4`.

The `Release` workflow runs on Linux, where zig builds the macOS program too. It stops when the four versions differ, the branch is not named after the version, or npm has a newer version, then:

1. Type-checks the engine, and runs `cargo clippy`, `cargo test`, and `cmod check .` once more on the commit it is about to publish.
2. Runs `cmod publish`, which runs `cargo xtask dist` in `cli/` to build `rulebook-darwin-arm64`, `rulebook-linux-arm64`, and `rulebook-linux-x64`, writes `SHA256SUMS`, tags `v<version>`, creates the GitHub release with every file attached, and then tags `rulebook--v<version>`.
3. Publishes `engine/` to npm with provenance.
4. Commits the version's `marketplace.json` and `Formula/rulebook.rb` to `main`, where Claude Code and Homebrew find the newest version. `scripts/update-formula.sh` points the formula at the release's `SHA256SUMS`.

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
