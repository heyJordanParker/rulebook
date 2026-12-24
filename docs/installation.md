# Installation

rulebook is one program, `rulebook`, for Macs with Apple silicon, and for Linux (glibc) on arm64 and x64. It does not support Intel Macs. It checks files on its own, and each agent harness runs it from a hook.

## Claude Code, through cmod

rulebook is a mod for [Claude Mod Manager (cmod)](https://github.com/heyJordanParker/cmod), version 29.0.0 or later:

```sh
cmod install heyJordanParker/rulebook
```

That installs the mod in Claude Code and puts the `rulebook` program on your `PATH`, in cmod's programs folder and `~/.local/bin`. `cmod update` installs a newer release. [Claude Code mod](claude-code.md) says what the mod does in each session.

## Homebrew

This repository is its own tap:

```sh
brew install heyJordanParker/rulebook/rulebook
```

`brew upgrade rulebook` installs a newer release.

## npm

A project with a `package.json` adds `@cmodjs/rulebook` as a dev dependency, so every teammate and CI run the same version without cmod, and `tsc` finds the types its config and rule files import:

```sh
bun add -d @cmodjs/rulebook
```

Its `node_modules/.bin/rulebook` runs the engine under your own Bun, 1.5 or newer, and answers `rulebook check` and `rulebook inspect rules`. Rules and configs also run without the package, because the program serves `@cmodjs/rulebook` to them itself.

## From source

```sh
cd cli
cargo xtask dist
```

`cargo xtask dist` compiles the engine with Bun and embeds it in each machine's program, `cli/dist/rulebook-<machine>`, with zig and `cargo-zigbuild` for the machines a Mac's own compiler does not build. On Linux, zig builds all of them. `cargo build` builds a program without an engine, which runs one only with `RULEBOOK_ENGINE=engine/src/main.ts`, the checkout's engine through `bun`.

## Set up a project

`rulebook init` in a project writes a `rulebook.config.ts` that extends `recommended`, and the hooks of each agent harness the project shows signs of. `--harness claude` hooks Claude Code without cmod, `--git-hook` checks every commit, and `--ci` writes a GitHub workflow. `rulebook doctor` then checks that each part answers, and `rulebook uninstall` removes only what `init` wrote. Running `init` again changes nothing.

## Check every agent harness

The rulebook mod checks every Claude Code session on a computer with cmod. Every other harness, and Claude Code without cmod, runs `rulebook hook <event> --harness <name>` from its hooks file, which `rulebook init` writes:

| Harness | Hooks file | Events |
| --- | --- | --- |
| Claude Code | `.claude/settings.local.json` | `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `Stop` |
| Codex | `.codex/hooks.json` | `PreToolUse`, `PostToolUse`, `Stop` |
| Cursor | `.cursor/hooks.json` | `beforeShellExecution`, `afterShellExecution`, `preToolUse`, `postToolUse`, `stop` |
| Gemini CLI | `.gemini/settings.json` | `BeforeTool`, `AfterTool`, `AfterAgent` |
| GitHub Copilot CLI | `.github/hooks/rulebook.json` | `preToolUse`, `postToolUse`, `agentStop` |
| Windsurf | `.windsurf/hooks.json` | `pre_run_command`, `post_run_command`, `pre_write_code`, `post_write_code` |
| Amp | `.amp/plugins/rulebook.ts` | `tool.call`, `tool.result`, `agent.end` |
| OpenCode | `.opencode/plugins/rulebook.ts` | `tool.execute.before`, `tool.execute.after` |
| Antigravity | `.agents/hooks.json` | `PreToolUse`, `Stop` |

`rulebook init` adds rulebook's entries beside the ones you wrote, names each new hooks file in `.git/info/exclude`, because each entry names this computer's `rulebook` path, and `rulebook uninstall` removes only rulebook's entries.

A hook reads the harness's own payload, checks a shell command as `@command`, a file write as the write will leave the file, and a call a message's `tools` match as that message, then answers in the harness's own form: Claude Code gets `permissionDecision: deny`, a Codex refusal exits 2 with the reason, Cursor gets `permission: deny`, Gemini CLI and OpenCode get `decision: deny`, and so on. An `ask` finding asks the person in Claude Code and Cursor, and refuses in every harness that cannot ask. A rule or linter that did not run reaches Claude Code as a `systemMessage`. A result hook records the edit or command for `@finish`. A stop hook checks the reply as `@reply`, then `@finish`, and refuses the end of the turn once. When the rewrite still breaks a rule, the turn ends with a `systemMessage` that quotes the refusal.

When rulebook cannot check a call, such as when a config fails to load, the call goes through, and the harness shows `rulebook did not check this:` and why, so a broken setup never blocks the agent. Claude Code shows it as the hook's error, because the hook exits 1, and every other harness gets it as a message. `RULEBOOK=0` turns every hook off for one process.
