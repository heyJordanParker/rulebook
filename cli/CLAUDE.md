# rulebook program

The `rulebook` program is how every harness, git hook, and the Claude Code mod reach the engine, so it works with no harness and no cmod.

# Facts

- `cargo xtask dist` embeds the Bun-compiled engine through `RULEBOOK_ENGINE_FILE` and `RULEBOOK_ENGINE_HASH`. `RULEBOOK_ENGINE=<engine/src/main.ts>` runs a checkout's engine through `bun` instead.
- `src/engine.rs` owns the engine: `run` starts a fresh one for a full `check` and `--staged`, and `ask` sends a question to the shared server, starting it `--detached` when none answers. A `check` of files, `--stdin-file-path`, or `--command` asks the `check` question.
- `program` unpacks the embedded engine once per hash, then deletes every older version's engine and version folder that no server lock holds, as Homebrew's cleanup does, because each release left up to 660 MB that nothing deleted.
- `rulebook __run_server` holds `server.lock` and execs the engine on `$TMPDIR/rulebook-<uid>/server.sock`, one for every version (Decision 0009). `server.lock` holds the server's version, build time, and pid. A newer `Build` ends the holder and takes the lock, and an older one asks it, so the server keeps answering every question an older program asks. The build time is the program's own, or the newest change in the `RULEBOOK_ENGINE` folder. A program with `RULEBOOK_ENGINE` has its server in `rulebook-<uid>-source`, so an unfinished engine never answers the computer's sessions.
- The server also holds `engine-<version>-<hash>.lock`, which keeps `program` from deleting an engine that runs.
- A detached server exits after 30 idle minutes, or `RULEBOOK_IDLE_EXIT_MS`.
- `ask` sends the program's whole environment with each question, and the server keeps only its `ENVIRONMENT` names.
- `serve` starts the engine with only `SERVER_ENVIRONMENT` and the `RULEBOOK_` and `XDG_` names, as sudo's `env_reset` does, because each worker inherits the server's environment and the first caller's `CLAUDE_CODE_SESSION_ID` reached every session's checks.
- `serve` starts the engine in `/`, as `daemon(3)` does, because the first caller's folder can be deleted while the server runs, and then every program a rule starts fails.
- `src/hook/` answers one harness event. `events.rs` turns each harness's payload into a Claude Code tool call, the record of a finished call, or a stop, and leaves every other event unanswered, `harness.rs` turns each answer into that harness's output, and `mod.rs` asks the engine between them.
- A hook's input may carry `rules`, the rule severities a caller turns on for that one check. The mod sends its own to the server directly.
- A hook fails open, because a broken setup must never block an Agent. Claude Code gets exit 1 with the reason on stderr, which it shows as a hook error. Codex, Copilot, Gemini, and Amp get a message in their own form, Cursor and OpenCode only before a tool call, and Windsurf and Antigravity get nothing.
- Claude Code gets JSON on exit 0, as tracer prints it: `permissionDecision` `deny` or `ask`, `additionalContext`, a `systemMessage` for each rule that did not run before a tool call, and `decision: block` at a stop.
- A stop with `stop_hook_active` still checks the reply and the finish, and a refusal then reaches the person as a `systemMessage`, never a block.
- `src/commands/` holds `approve`, `doctor`, `init` with `uninstall`, `log`, and `status`. `src/main.rs` handles `check`, `inspect rules`, and `completions`. `approve`, `log`, `status`, `inspect rules`, and `doctor` ask the server, so the engine alone reads the state and the rules.
- `init` writes a file only when its text changes, so running it again changes nothing. It names each hooks file it creates in `.git/info/exclude` between `# >>> rulebook >>>` markers, because a trailing comment breaks a gitignore pattern.
- `init --ci` runs the npm package through `bunx`, at the program's own version, so CI needs no install step.
- `tests/hook.rs` runs the built program on the checkout's engine in a home under `/tmp`, because a Unix socket's path must stay under 104 bytes.
