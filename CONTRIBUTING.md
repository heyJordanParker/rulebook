# Contributing to rulebook

## Prerequisites

- Bun 1.5.0, which runs the engine and the mod, and checks JavaScript and TypeScript in the built program
- Rust stable with `clippy`, which builds the `rulebook` program
- zig and `cargo-zigbuild`, to build the programs of other machines, and on Linux every program

## Layout

- `src/` is the Claude Code mod. It asks the shared engine server about each event it checks, over the socket the `rulebook` program starts.
- `engine/` is the TypeScript engine and the npm package `@cmodjs/rulebook`: configs, rules, linters, and the server.
- `cli/` is the Rust program `rulebook`. It embeds the compiled engine, shares one engine server over a Unix socket, and answers every harness's hooks. `cli/CLAUDE.md` holds its facts.

`.claude/CLAUDE.md` holds the decisions behind each part.

## Checks

Run every check before you open a pull request:

```sh
bun install && bun install --cwd engine
bun run test
```

`bun run test` type-checks the engine, and tests and lints everything. `bun run test engine/tests/rules.test.ts` runs only the files you name.

`cmod link` builds the program for this machine and loads the checkout in every Claude Code session. `RULEBOOK_ENGINE=$PWD/engine/src/main.ts cli/.target/debug/rulebook check` runs a debug program on the checkout's engine. [Releasing](docs/releasing.md) publishes a version.

## Guidelines

- A hook works for under 10 ms of the processor in its program and under 2 in the engine, so keep work off the hook's path and in the engine's warm worker. [How it works](docs/how-it-works.md) gives the command that measures each.
- A hook that cannot check a call lets it through and says why. Never block an agent on rulebook's own failure.
- Each new rule kind, harness, or command comes with a test that fails without it.
- Contributions are licensed under the [MIT License](LICENSE).
