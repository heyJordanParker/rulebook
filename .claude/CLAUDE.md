# rulebook

You write a rule once, and no Agent's work breaks it again. Every decision passes three tests:

- **Agents know the rules before they write.** An Agent sees every rule that covers the file, reply, or inbox item it is about to write.
- **Every write is checked before it lands, as fast as possible.** A broken rule refuses the write with the flagged line, and the fastest check that can catch a mistake catches it.
- **A rule graduates from narrow to broad.** A rule starts in the narrowest scope that needs it and moves broader once it proves true there, so no project learns the same lesson twice.

# Facts

## The mod and the server
- `node_modules/@cmodjs/core/docs/` documents the installed cmod, from `index.md`. Read it before cmod work, because training data is out of date.
- `cli/` is the `rulebook` program, a Rust workspace copied from tracer. `cli/Claude.md` holds its facts.
- The repository root is the mod, `src/mod.tsx`. It asks the server's `call`, `record`, `stop`, and `rules` questions over the socket that cmod's `singleInstance` `program` job, `rulebook __run_server`, prints, because starting `rulebook hook` cost 4 ms of CPU per call. Every check lives in `engine/src/`, and `cli/src/hook/` only turns each other harness's payload into those questions.
- The mod keeps only what a hook cannot do: the rules listing, `rulebook/Rules`, an `ask` kept by `callId`, and the once-per-turn refusal. It reads the session's environment once with `env -0` and sends it with each question, as `rulebook hook` does.
- The server answers in worker threads, one per project root and `ENVIRONMENT` values, so no project's configs answer for another. A worker stops after 15 idle minutes, as eslint_d does.
- After each answer a worker names every path its state read, failed tries too. Before each question the server stats them and replaces the worker when one changed, because a process cannot unload a module.
- A worker caches the imported set, because `git ls-files` took seconds in large repositories. A checked write to a Claude.md or rules file joins `watchImportSource`, so the worker is replaced after the write lands, never before.
- `Bun.spawn` and `Bun.which` read the process's environment, not a worker's, so every spawn passes `process.env`. `serve.ts` passes `idleTimeout: 0`, because Bun 1.4.4 closes a quiet request after 10 s.
- `engine/src/state.ts` alone reads and writes rulebook's state, under `RULEBOOK_STATE_DIR` or the XDG state folder. `approve` and `events` are engine questions, so the program never computes the folder.
- `sessions.current.beforeTurnEnd` hears only the main agent and has no `answer` yet, so the mod checks the turn's last `Reply` and sends `stop_hook_active` once `memory.refusedTurn` holds the turn.
- The mod lists the rules once per session and drops the listing when `fs.onChange` sees its `sources` change. It tests paths against `globRegExp` regular expressions, because Claude Code's hooks loader runs only relative ES modules and picomatch is CommonJS. `memory.shown` holds what each Agent has read, reset at its start and compaction.
- The mod provides `rulebook/Rules`, typed in `types/index.d.ts`, and asks `Check` before each hook, which carries the answers as `rules` for `withSeverities`. `providers()` lists nothing during `setup`.
- cmod's `beforeToolCall` cannot ask, so the mod keeps an `ask` answer by `callId` for `beforePermissionCheck`, which needs `"approve": true`.

## Checks
- `rulebook check` copies Biome's flags. It asks the server about files and stdin, as eslint_d does, and a full run or `--staged` starts a fresh engine, whose minutes of work would slow a worker's checks.
- An `ask` finding asks only in a check with a `call`, and is an `error` in any other.
- `engine/tests/ask.ts` answers a question in a fresh process, so the tests compare the server's answers with it.
- `inScope` drops `runs: manual` rules only from an Agent's write or tool call, so every `rulebook check` runs them.
- A Claude.md, or a markdown file one imports, reaches a rule as Claude Code reads it, with a blank line for each hidden line. `linesWritten` diffs whole lines and counts every line written past 1,000 changed lines, because the diff's cost grows with length times change.
- `context.previous` is the disk text before an edit, or the `HEAD` text in a commit, in the same Claude.md view, and absent for a new file and in a full run. A finding on the root is `isWhole` and never existing. A rule test's `rulebook-expect` comment with only blank lines after it matches only an `isWhole` finding.
- A write whose text `editedText` cannot compute is checked with no text, so only a rule that reads `context.call` and reports the root flags it.
- A tool call's message is every string field of its input joined by blank lines. `@command` is only the command, and its `ast` is a `Shell` from `parseShell` of `@cmodjs/core`, because the ast-grep bash tree missed `sudo`, `bash -c`, and full paths. `shellOf` resolves each command's `folder` from the call's `cwd`, as cmod's `callEffects` does, because a rule that resolved `''` read the server's own folder.
- A message's name, such as `@reply`, never reaches the disk, and only a glob that starts with `@` matches one.
- `rulebook check --staged` checks each staged file against its `HEAD` text. Linters lint a `git archive` of the staged tree and, only when that has an error, of `HEAD`'s, one after the other because runs share a cache folder, and refuse each error only the staged tree has.
- The copies link only the ignored dependency folders a linter's `copies` names and Mago's `source.includes`. A linter that fails on `HEAD` turns its errors into warnings.

## Rules and configs
- `engine/` is the npm package `@cmodjs/rulebook`. `engine/src/api.ts` is its Public API, which `engine/src/modules.ts` serves at runtime, because a rule folder has no `node_modules`.
- `loadSettings` merges `BUILT_IN`, the global config, and the nearest `rulebook.config.ts` walking up to the filesystem root, as ESLint 10 does, flattening `extends` left to right. It reads no Claude Code plugin's config.
- A config's globs are relative to its folder, and `rootRelative` rewrites them to the project root at load.
- `engine/src/builtins.ts` holds the built-in rules, `off` until a config sets them, but `rulebook/no-self-approval`. `SUPPRESSIONS` needs one entry per `LinterName`, so a new linter fails the type check until it adds its own.
- A `.yml` rule holds one of `rule`, `command`, `regex`, or `finish`, or only `files`. `command` copies cmod's command patterns. `exampleReports` proves `valid` and `invalid`, and `weakenings` compares each rule with a base commit's copy.
- `loadRules` skips a rule file that fails, and only the `rules` listing and a full run report it, once across all sessions.
- A script rule is an ESLint 9.7 rule. `visited` runs its visitors from one ast-grep `findAll`, because visiting every node took 45 times as long, so it offers no selectors or `:exit` visitors. `unknownKinds` fails a visitor that names no node kind.
- An agentic rule runs as the one Skill of a temporary plugin through `claude -p` with hooks off, its Skill the first argument, because `claude -p` waits 3 s for stdin.
- `model: jev` runs a rule on TypeSafe's Jev through `runJev`, one `noul` question per line, in windows of `WINDOW` characters, because Jev refused 1,100 lines at once. It sends `jev-latest`, because TypeSafe refuses `jev`. The key is the cmod secret `jev`.
- `engine/src/claude-md.ts` reads Claude.md files, rules folders, and imports the way Claude Code 2.1.317 does, with `marked` pinned at Claude Code's 15.0.0, because 15.0.12 and later lex images and loose lists differently. It alone reads `CLAUDE_CONFIG_DIR`.

## Linters
- `engine/src/linters.ts` owns every linter. A linter runs only when a config's `linters` lists it. A full run lints from each outermost config folder and keeps findings only for files whose configs list that linter.
- `programOf` runs the project's own copy first. oxlint, Biome, and Stylelint ship inside rulebook, and the rest fall back to `PATH`. Pint is Composer's `laravel/pint`, never Homebrew's `pint`.
- `mago analyze` and `tsc` run only over the whole project, because one analyzed write took up to 105 s.
- oxlint has no stdin, and Biome's stdin lint prints nothing, so `engine/src/lsp.ts` reads both from their language servers. A write also runs `biome format`, because Biome's server skips formatting, and `assist/` findings are errors, as `biome check` makes them.
- oxlint and Stylelint run under rulebook's own Bun, because oxlint starts several times faster than under Node. oxlint's napi and Biome's JS API ignore config files on disk, so both start per write.
- Linter output goes to temp files, because Bun leaves a child's stdout non-blocking. Biome's socket path must stay under 104 bytes, so test homes live under `/tmp`.

## Build and release
- `engine/build.ts` embeds every parser and linter, rewrites embedded paths to `/$bunfs/root/`, packs linters with the system `tar`, because `Bun.Archive` writes every mode as 644, and turns off `autoloadDotenv`. A compiled program finds the worker as `./src/worker.ts`.
- `.claude-plugin/plugin.json`, `engine/package.json`, and `cli/Cargo.toml` carry one version. Raising all three and pushing to `main` releases through `.github/workflows/release.yml`, on macOS because only a Mac builds the macOS programs, to cmod, npm, and `Formula/rulebook.rb`, which `scripts/update-formula.sh` rewrites from the release's `SHA256SUMS`. The workflow rewrites it, because a release the workflow's token makes starts no other workflow.
- `docs/` is the user documentation, and `README.md` links every page.
- `bun test` in the root runs the engine and mod tests, and `cargo test` in `cli/` the program's. `bun run check` in `engine/` type-checks, after `cmod check` in a fresh clone. `cmod link` loads this checkout and builds `rulebook` into cmod's programs folder.
