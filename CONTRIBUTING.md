# Contributing to rulebook

## Prerequisites

- Bun 1.4.4, which runs the engine and the mod
- Rust stable with `clippy`, which builds the `rulebook` program
- zig and `cargo-zigbuild`, only to build the Linux programs on a Mac

## Layout

- `src/` is the Claude Code mod. It runs `rulebook hook` for each event it checks, and answers what the program prints.
- `engine/` is the TypeScript engine and the npm package `@cmodjs/rulebook`: configs, rules, linters, and the server.
- `cli/` is the Rust program `rulebook`. It embeds the compiled engine, shares one engine server over a Unix socket, and answers every harness's hooks. `cli/Claude.md` holds its facts.

`.claude/CLAUDE.md` holds the decisions behind each part.

## Checks

Run every check before you open a pull request:

```sh
bun install && bun install --cwd engine
bun run --cwd engine check
bun test
cargo clippy --manifest-path cli/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path cli/Cargo.toml
```

`cmod link` builds the program for this machine and loads the checkout in every Claude Code session. `RULEBOOK_ENGINE=$PWD/engine/src/main.ts cli/.target/debug/rulebook check` runs a debug program on the checkout's engine. [Releasing](docs/releasing.md) publishes a version.

## Guidelines

- A hook answers in about 10 ms, so keep work off the hook's path and in the engine's warm worker.
- A hook that cannot check a call lets it through and says why. Never block an agent on rulebook's own failure.
- Each new rule kind, harness, or command comes with a test that fails without it.
- Contributions are licensed under the [MIT License](LICENSE).
