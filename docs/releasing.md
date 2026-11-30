# Releasing

A push to `main` that raises the version publishes it everywhere: the Claude Code mod, the `rulebook` programs, the npm package `@cmodjs/rulebook`, and the Homebrew formula.

## Release

1. Raise `version` in `.claude-plugin/plugin.json`, `engine/package.json`, and `cli/Cargo.toml` to the same number, and add the version to `CHANGELOG.md`.
2. Run every check in [CONTRIBUTING.md](../CONTRIBUTING.md), `cmod check .`, and `cmod publish --dry-run .`, which builds the release without pushing.
3. Commit and push to `main`.

The `Release` workflow runs on a Mac, because only a Mac builds the macOS programs. It stops when the three versions differ, then:

1. Runs `cargo test` and `cmod check .`.
2. Runs `cmod publish`, which runs `cargo xtask dist` in `cli/` to build `rulebook-darwin-arm64`, `rulebook-darwin-x64`, `rulebook-linux-arm64`, and `rulebook-linux-x64`, writes `SHA256SUMS`, tags `v<version>`, and creates the GitHub release with every file attached.
3. Runs `scripts/update-formula.sh` on the release's `SHA256SUMS`, which points `Formula/rulebook.rb` at the new version and its four builds, and commits the formula to `main`.
4. Publishes `engine/` to npm with provenance.

Each step skips a version it already published, so running the workflow again finishes a release that stopped partway. A run for an older commit leaves the release to the run for `main`.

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
