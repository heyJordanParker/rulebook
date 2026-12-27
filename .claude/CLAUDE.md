# rulebook

You write a rule once, and no Agent's work breaks it again. Every decision passes three tests:

- **Agents know the rules before they write.** An Agent sees every rule that covers the file, reply, or message it is about to write.
- **Every write is checked before it lands, as fast as possible.** A broken rule refuses the write with the flagged line, and the fastest check that can catch a mistake catches it.
- **A rule graduates from narrow to broad.** A rule starts in the narrowest scope that needs it and moves broader once it proves true there, so no project learns the same lesson twice.

@../Module.md
@../Capabilities.md
@../UX.md
@../Precedent.md

# Facts

## The mod and the server
- `node_modules/@cmodjs/core/docs/` documents the installed cmod, from `index.md`. Read it before cmod work, because training data is out of date.
- `cli/` is the `rulebook` program, a Rust workspace copied from tracer. `cli/CLAUDE.md` holds its facts.
- The repository root is the mod, `src/mod.tsx`. It asks the server over the socket that cmod's `singleInstance` `program` job, `rulebook __run_server`, prints, because a warm server answers faster than a started program (Decision 0001). Every check lives in `engine/src/`, and `cli/src/hook/` only turns each other harness's payload into the same questions.
- The mod asks the engine about each call, finished call, and turn end, as `cli/src/hook/` does for the other harnesses. Beside that it holds only what a hook cannot do: the rules listing, the `/rulebook` command and its results view, `rulebook/Rules` and `rulebook/Results`, the check of each Board post, an `ask` kept by `callId`, and the once-per-turn refusal.
- The server answers in worker threads, one per project root and `ENVIRONMENT` values, so no project's configs answer for another. A worker stops after 15 idle minutes, as eslint_d does.
- ast-grep frees a tree only after two garbage collections, and JavaScriptCore never counts its memory, so `collectTrees` collects after every 500,000 parsed characters (Decision 0002).
- After each answer a worker names every path its state read, failed tries too. Before each question the server stats them and replaces the worker when one changed, because a process cannot unload a module.
- A worker caches the imported set, because `git ls-files` took seconds in large repositories. A checked write to a CLAUDE.md or rules file joins `watchImportSource`, so the worker is replaced after the write lands, never before.
- `engine/src/environment.ts` gives `homedir()`, `Bun.spawn`, and `Bun.spawnSync` in a worker the environment of the session that asks, because in Bun they read the server process's, and a rule then refused work by another session's home folder. `worker.ts` imports it first. `Bun.which` still reads the process's, so every `Bun.which` passes its `PATH`. `serve.ts` passes `idleTimeout: 0`, because Bun otherwise closes a quiet request.
- `engine/src/state.ts` alone finds rulebook's state folder, and only it, `slots.ts`, and `bun.ts`, which has `bun check` keep a project's types there, read or write in it, so the program never computes the folder.
- `sessions.current.beforeTurnEnd` hears only the main agent and has no `answer` yet, so the mod checks the turn's last `Reply`, refuses once per turn, and only logs a warning once `memory.refusedTurn` holds the turn.
- The mod tests paths against `globRegExp` regular expressions, because Claude Code's hooks loader runs only relative ES modules and picomatch is CommonJS. `providers()` lists nothing during `setup`.
- cmod's `beforeToolCall` cannot ask, so the mod keeps an `ask` answer by `callId` for `beforePermissionCheck`, which needs `"approve": true`.

## Checks
- `rulebook check` copies Biome's flags. It asks the server about files and stdin, as eslint_d does, and a full run or `--staged` starts a fresh engine, whose minutes of work would slow a worker's checks.
- `engine/tests/ask.ts` answers a question in a fresh process, so the tests compare the server's answers with it.
- A CLAUDE.md, or a markdown file one imports, reaches a rule as Claude Code reads it, with a blank line for each hidden line. `linesWritten` counts every line written past 1,000 changed lines, because the diff's cost grows with length times change.
- `@command`'s `ast` is a `Shell` from `parseShell` of `@cmodjs/core`, because the ast-grep bash tree missed `sudo`, `bash -c`, and full paths. `shellOf` resolves each command's `folder` from the call's `cwd`, as cmod's `callEffects` does, because a rule that resolved `''` read the server's own folder.
- `--staged` lints a `git archive` of the staged tree and, only when that has an error, of `HEAD`'s, one after the other because runs share a cache folder.

## Rules and configs
- `engine/` is the npm package `@cmodjs/rulebook`. `engine/src/api.ts` is its Public API, which `engine/src/modules.ts` serves at runtime, because a rule folder has no `node_modules`.
- `loadSettings` merges configs as ESLint 10 does, walking up to the filesystem root. It reads no Claude Code plugin's config.
- A script rule is an ESLint 9.7 rule. `visited` runs its visitors from one ast-grep `findAll`, because visiting every node is far slower (Decision 0004), so it offers no selectors or `:exit` visitors.
- An agentic rule runs as the one Skill of a temporary plugin through `claude -p` with hooks off, its Skill the first argument, because `claude -p` waits 3 s for stdin.
- `model: jev` sends one `noul` question per line, in windows of `WINDOW` characters, because Jev refuses long requests, and sends `jev-latest` (Decision 0005). The key is the cmod secret `jev`.
- `engine/src/claude-md.ts` reads CLAUDE.md files, rules folders, and imports the way Claude Code 2.1.317 does, with `marked` pinned at Claude Code's 15.0.0, because 15.0.12 and later lex images and loose lists differently. It alone reads `CLAUDE_CONFIG_DIR`.

## Linters
- Pint is Composer's `laravel/pint`, never Homebrew's `pint`.
- `mago analyze` runs only over the whole project, because one analyzed write took up to 105 s.
- A worker watches every linter config a write read, because Stylelint stays loaded in it.
- `bun check` reads files from disk, so `engine/src/bun.ts` keeps a folder of links to the project in the temporary folder, and writes the pending text there. Bun follows those links by the path they stand at, so a file that imports the written one reads the pending text.
- `engine/src/known-types.ts` decides whether Bun checks a write's file alone or with the whole project (Decision 0031). `bun check --listFiles` loads every file again, so the whole project is listed only when the saved list is older than an install or a commit.
- `bun lint --stdin` reads the written file's own imports from disk when it looks for a loop, so a write whose imports lead back to it is linted once more in a copy of the files they reach.
- `bun lint --stdin` and `bun fmt --stdin-filepath` skip no ignored file, so `isIgnored` reads `ignorePatterns` itself.
- Stylelint runs under rulebook's own Bun, so a project needs no Node.
- Linter output goes to temp files, because Bun leaves a child's stdout non-blocking.

## Build and release
- rulebook builds and tests with Bun 1.5.0, whose checker its `bun` linter is (Decision 0029), and `engine/build.ts` refuses an older one.
- `main` is the development branch, and `release`, which `cmod publish` writes, is the production branch. A thread is built on the branch `<thread id>`, and `ci.yml` runs on each push of it. Once the thread's proof is accepted, rebase that branch on `main`, push it, and push the same commit to `main` once its `ci.yml` run is green, because `main`'s ruleset refuses a commit without a green `test` and a green `mod` check. `mod` runs `cmod check`, because only it writes the types the mod is checked against. No workflow asks GitHub for a Mac, so run `bun run test` on your Mac before each push, which alone runs the two memory tests (Decision 0025). Only a deploy key bypasses it: `release.yml` pushes its own commits with the write deploy key in the `RELEASE_DEPLOY_KEY` secret, because GitHub lets no app bypass a ruleset on a personal account. A deploy key's push starts workflows, so `release.yml` skips the commit `cmod publish` makes, whose message starts with `release v` (Decision 0007).
- `engine/build.ts` packs linters with the system `tar`, because `Bun.Archive` writes every mode as 644. A compiled program finds the worker as `./src/worker.ts`. It reads a project's `tsconfig.json` paths only with `autoloadTsconfig`, which `bun` itself needs no flag for, so test an import path on the built program.
- `package.json`, `.claude-plugin/plugin.json`, `engine/package.json`, and `cli/Cargo.toml` carry one version. Pushing a commit of `main` to a `release-<version>` branch releases it whole through `.github/workflows/release.yml`, to cmod, npm, and `Formula/rulebook.rb`. A push to `main` releases nothing (`docs/releasing.md`). The workflow rewrites the formula itself, because a release the workflow's token makes starts no other workflow.
- `docs/` is the user documentation, and `README.md` links every committed page outside `docs/plans/`, which holds each accepted Plan, `docs/designs/`, which holds each accepted design, and `docs/architecture/decisions/`, which records the measurements behind these Facts.
- `bun run test` in the root runs the full suite: the engine's types, the engine and mod tests with every file at once, and `cargo clippy` and `cargo test` in `cli/`. A new engine test asks the server `engine/tests/project.ts` starts for its file, and starts `rulebook` itself only to test the program's own flags (Decision 0008). Its last line gives the suite's processor seconds. It gives the tests a temporary folder of their own in `/tmp`, because Bun lists every folder above a file it loads, and a Mac's own temporary folder can hold 200,000 entries. `bun run test <file>` runs only the files it names, and runs a test its limit stopped once more, which `bun test` does not (Decision 0006). `cmod link` loads this checkout and builds `rulebook` into cmod's programs folder.
