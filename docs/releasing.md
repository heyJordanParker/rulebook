# Releasing

A push to a `release-<version>` branch publishes that version everywhere: the Claude Code mod, the `rulebook` programs, the npm package `@cmodjs/rulebook`, and the Homebrew formula. The branch holds the last version and the finished commits, so unfinished work on `main` stays out. A push to `main` publishes nothing.

## Release

1. Branch from the last version: `git worktree add -b release-0.18.4 ../rulebook-0.18.4 v0.18.3`.
2. Pick the commits of each finished thread, oldest first: `git cherry-pick <commit>`.
3. In one last commit, raise `version` in `package.json`, `.claude-plugin/plugin.json`, `engine/package.json`, and `cli/Cargo.toml` to the branch's version, run `cargo update --workspace` in `cli/`, and add the version to `CHANGELOG.md`.
4. Run every check in [CONTRIBUTING.md](../CONTRIBUTING.md), `cmod check .`, and `cmod publish --dry-run .`, which builds the release without pushing.
5. Push the branch: `git push origin release-0.18.4`.
6. Cherry-pick the last commit onto `main` with your next push there, so `main` carries the version too.

The `Release` workflow runs on a Mac, because only a Mac builds the macOS programs. It stops when the four versions differ, the branch is not named after the version, or npm has a newer version, then:

1. Type-checks the engine, and runs `cargo clippy`, `cargo test`, and `cmod check .`, because CI never saw the picked commits together.
2. Runs `cmod publish`, which runs `cargo xtask dist` in `cli/` to build `rulebook-darwin-arm64`, `rulebook-darwin-x64`, `rulebook-linux-arm64`, and `rulebook-linux-x64`, writes `SHA256SUMS`, tags `v<version>`, creates the GitHub release with every file attached, and then tags `rulebook--v<version>`.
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
