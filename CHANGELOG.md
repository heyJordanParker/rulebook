# Changelog

What changed in each version of rulebook, for the people who use it. cmod publish releases the section for the version, and Settings shows it.

## [Unreleased]

## [0.22.0]

### Changed
- With `sharp` in `linters`, an agent hears which other file its write breaks, as a warning that names the file and its line. Before, those errors were dropped.

### Fixed
- With `sharp` in `linters`, a write or a project with no PHP# type error is checked by PHP#'s lint too. Before, rulebook failed to read PHP#'s second report, so it reported that `sharp` did not run.

## [0.21.2]

### Changed
- A TypeScript write is checked for less work where most files need only a part of the project. rulebook has Bun check the written file with what it imports, and the whole project only where that is less work. In a project of 900 files the median write works for about 0.3 seconds where it took 0.5, with the same findings. A commit still checks the whole project.

### Fixed
- A rulebook server ends within a minute once the temporary folder it was started in is deleted. Before, each test or agent with a `TMPDIR` of its own left a server running for 30 minutes.
- Your global rules can be changed in another worktree of the repository that holds them. Before, no call was checked in that worktree's rule folder, and each commit there failed with `the plugin "global" is already named by`. The worktree's own copy of the rules now checks the work there.

## [0.21.1]

### Fixed
- An agent can add an import, a constant, or a function in one edit and use it in the next. Before, a `tsconfig.json` with `noUnusedLocals` refused the first edit with `bun/TS6133`, and the other order was refused for the missing name. A missing name is still refused.
- A commit that leaves a name unused is refused wherever `tsconfig.json` forbids it. Before, it passed when a lint rule only warned of the same name.
- A changed rule no longer slows the next write down in a project with many files. rulebook lists the project's rules and checks the write without looking for its untracked files again. In a project of 62,000 files that took 0.6 seconds for the rules, and 0.9 to 1.4 more for a Markdown file. Each now takes about 0.1.
- A commit check works for less, and stays fast as a commit grows. rulebook reads all of a commit's files with one git program, where it started two for each file. A commit of ten files works for about 0.3 seconds where it took 0.5, and one of 65 files for 0.5 where it took 1.8.
- A commit that adds or moves a submodule is checked. Before, the check failed with `git show` and `bad object`, so the commit hook refused the commit.

## [0.21.0]

### Added
- A script rule can read what a text draws on the cmod Board: `references` from `@cmodjs/rulebook` gives each thread, person, agent, channel, project, and time with its place, as cmod reads it.

### Changed
- `rulebook doctor` gives the work the processor did for the engine's answer, such as `the engine answered with 12 ms of work`. Before, it gave the time on the clock, which was mostly how busy the computer was.

### Fixed
- A busy computer no longer stops a linter that works normally. A linter uses up its `timeout` with its own work, never with the time it waits for a processor. Before, a write could land with none of the linter's findings and the note `it ran past 30 s`. A linter that hangs is still stopped, about a second past its `timeout`.
- An agent goes on at once after a tool call, also when a rule has just changed. Before, the first finished call after the change waited until rulebook had listed the project's rules again, for seconds in a project with many files. A changed rule is shown to the agent at a later call, and it refuses a write from the moment it changed.

## [0.20.0]

### Changed
- `biome`, `oxlint`, and `tsc` are no longer linters rulebook runs. A config that lists one fails and names `bun`, which checks types, mistakes, and format in their place and comes with rulebook. rulebook now leaves one process of its own running, however many projects are open.
- A write in a project whose `bunfig.toml` turns on `import/no-cycle` takes less processor time, because rulebook looks for an import loop once in place of twice.
- `rulebook check --profile-rules` shows each rule, linter, and step by the processor time it worked plus the time it waited, so a busy computer changes no number. A new `waited` column says how much of the total was waits, such as for a model's answer. With the flag, rules and linters run one after the other.

### Fixed
- A comment that allows an import loop, such as `// eslint-disable-next-line import/no-cycle`, no longer gets the write refused as an unused comment.

## [0.19.8]

### Changed
- An agent's turn ends sooner. rulebook asks cmod for the session's last two messages to find the reply it checks, and reads the whole turn only when neither is a reply.

## [0.19.7]

### Fixed
- A rule on shell commands reads the right folder after `cd` to a variable the same line sets, such as `T=/tmp/copy; cd $T/app; bin/deploy`. Before, it judged the session's own project, so a rule could refuse correct work there, or let a command through that it refuses in `app`.
- rulebook no longer sends the other mods a request before each check when none of them listens.

## [0.19.6]

### Fixed
- A rule reads the home folder of the session that asks, also through `homedir()` and in each program it starts with `Bun.spawn` or `Bun.spawnSync`. Before, it read the home folder of the program that started the rulebook server, so after a test with its own `HOME` started it, a rule could refuse correct work in every session.

## [0.19.5]

### Fixed
- A rule that starts another program keeps working after an agent deletes the folder the rulebook server started in. Before, such a program could fail in every session until another server took over, so a rule could refuse correct work.

## [0.19.4]

### Changed
- `recommended` tells an agent to add an import, a declaration, an export, or a new file before the edit that uses it, in each project that type checks its edits. Agents wrote the use first, had the edit refused, and sent it again.

## [0.19.3]

### Fixed
- `rulebook check --profile-rules` gives each rule only its own time. Before, the first check of a fresh start could count a slow rule's time for the fast rules beside it too. The time to load ast-grep now counts under `rulebook: loading rules`.
- A reopened Claude Code session takes its first message sooner, because rulebook no longer makes it draw the whole conversation again while it starts.

## [0.19.2]

### Fixed
- An agent no longer waits longer at the end of its turn, or at a refusal, because its session is long. rulebook read the record of everything the session did each time. Now it reads that record only where a `finish` rule is on.

### Changed
- rulebook records a session's edits and commands only where a `finish` rule is on, and keeps its refusals in a `refusals` folder. The `sessions` folder in `~/.local/state/rulebook` can hold hundreds of megabytes from earlier versions. Delete it once no session runs an earlier version, unless a project of yours turns a `finish` rule on.

## [0.19.1]

### Fixed
- With `linters: ['bun']`, a commit with a syntax error is refused, and so is every type error in the files beside it. A write is also checked while another file has a syntax error. Before, one syntax error stopped the whole type check, and the commit or the write went through with a note.

## [0.19.0]

### Added
- `linters: ['bun']` checks the types, mistakes, and format of JavaScript and TypeScript with Bun 1.5.0, which comes with rulebook, so a project needs no TypeScript, Biome, or oxlint for it. It reads `bunfig.toml`, an oxlint or ESLint config, and `tsconfig.json`. Each write starts it, and nothing stays running.
- `rulebook check --profile-rules` adds a table with the time each rule, linter, and step of the check took, the slowest first. With `--reporter=json` the times are under `profile`.

### Fixed
- Biome finds every error in the file an agent writes, also while other folders are checked. Before, a write could go through with an error in it once a second folder, such as a worktree, used the same Biome.
- A broken `biome.json` gives Biome's reason at once. Before, the check ran until its time limit.

### Changed
- One rulebook server runs on a computer, whatever versions are installed. A newer version ends the older one's server, and an older version asks the newer one. Before, each version ran its own. A session that still runs 0.18 keeps its server until you reload it.
- `biome`, `oxlint`, and `tsc` leave rulebook in a later version. `bun` takes their place.
- `@cmodjs/rulebook` from npm needs Bun 1.5 or newer.
- No Biome stays running between writes. rulebook starts the project's own Biome for each write.
- No rule is on until a config turns it on. `rulebook/no-self-approval`, which refuses an agent's `rulebook approve`, was on in every project, and `recommended` now turns it on. A config that doesn't extend `recommended` keeps it with `rules: { 'rulebook/no-self-approval': 'error' }`.
- An import loop still refuses the write that closes it, when the project's Biome config turns `noImportCycles` on. Biome's other rules that need the whole project, such as `noUnresolvedImports`, run in `rulebook check` and on a commit, no longer on a write.

### Removed
- rulebook has no program for Intel Macs anymore. It runs on Macs with Apple silicon, and on Linux on arm64 and x64.

## [0.18.7]

### Changed
- `rulebook check` on a whole project is several times faster. It parses a file only for a rule that visits its nodes, and proves a shared rule's examples only in the project that holds the rule.
- A finding quotes at most the first 500 characters of its line, so an error in a file with one very long line stays readable.

## [0.18.6]

### Changed
- An agent reads what to do about a wrong rule. It leaves undone only the part the rule refuses by mistake, and reports the rule to its owner with the refused call. Before, some agents wrote other words to pass the rule and told nobody. Name each rule's owner in your CLAUDE.md.
- `rulebook/duplicate-instructions` tells agents exactly what it reports: a paragraph that repeats in one Prompt, or from an instruction file above it. It reports the same repeats as before.

### Fixed
- Biome checks a write even when its server starts slowly, as it does on a busy computer. Before, the check failed, and the server could keep running afterwards.
- A linter that cannot start always gives its reason. Before, the finding sometimes held only the exit code.

## [0.18.5]

### Added
- Another mod can read the results of the last `/rulebook` run, through the cmod interface `rulebook/Results`. It answers whether the run is idle, running, done, or failed, with each file's findings and the rules that did not run.

### Fixed
- A session whose folder was renamed or removed is still checked. Before, every check in it failed, so a write that broke a rule passed.

## [0.18.4]

### Added
- A rule names the roles it checks. `roles: ['builder']` beside `files` checks only a session whose agent holds one of those roles, and only that session sees the rule. A rule without `roles` checks every session, as before. A pull request that makes a rule check fewer roles fails as weakened.

### Changed
- rulebook needs cmod 29.0.0 or newer, which gives each session its agent's roles.

## [0.18.3]

### Changed
- An agent whose call is refused reads that it finishes the task in a way every rule allows. Before, it read only that a person approves a refused call, and some agents stopped there.

## [0.18.2]

### Changed
- `rulebook check` runs its Claude Code sessions in turns. Every check on the computer shares one limit, half its processor cores, so checking several projects at once no longer fills the memory. A check of many files takes longer, and an agent's write waits for no turn.
- A rule's `timeout` starts when its own session does, so waiting for a turn never fails a rule.
- Each session starts without your plugins and MCP servers, except those its rule names.
- A rule whose `allowed-tools` names `Grep` or `Glob` and not `Bash` searches with those tools and starts no shell. Claude Code on macOS and Linux left both tools out, so such a rule searched through Bash.

## [0.18.1]

### Fixed
- Every example of a tool message names WebFetch, a tool built into Claude Code. The old examples named a retired mod, so a rule copied from them checked nothing.
- The docs say that a tool call is checked under the first message that matches its tool, so a second message on the same tool checks nothing.

## [0.18.0]

### Added
- A rule names what it found. `context.report` takes `data`, and each `{{ name }}` in the rule's `message` and `fix` shows its value, as ESLint's message placeholders do.
- A write or a commit of a rule file with a syntax error is refused as `rulebook/syntax-errors`, at the line of the error. It landed before, and the rule then checked nothing in every session. A project whose rule is already broken still commits its other files.

### Fixed
- A rule that does not load names its syntax error and the line, in place of "3 errors building".

## [0.17.1]

### Fixed
- The mod keeps the rulebook server's address between questions, and reads it again only when a question fails, so each tool call and tool result makes one request to the server instead of two. Each extra request waited 9 to 902 ms on a busy session.

## [0.17.0]

### Added
- `tsc` checks every write's types against the project's other files, and refuses the write on an error. It ran only in full runs and commits before.
- The `sharp` linter checks every `.sharp` write with PHP#'s own `sharp build --stdin-input`, and a full run and a commit with `sharp build`. Its issues are `sharp/<code>`.

### Fixed
- A `mago` or `sharp` that exits 1 with no report, such as a `sharp` older than the project pins, lands the write with its refusal as a failure. It passed the write before.

### Changed
- `tsc`, Biome, and oxlint keep one language server running per project, so a write no longer waits for them to start. A Biome check of a write took 413 to 435 ms before, most of it starting Biome twice.

## [0.16.3]

### Fixed
- rulebook deletes the engines and linters of older versions it unpacked, once no running server uses them. It kept every one before, which had grown to 15 GB.

## [0.16.2]

### Changed
- Every release ships from a commit whose full test suite passed on macOS, because a commit reaches `main` only after its CI run is green.

## [0.16.1]

### Changed
- A rule file that fails to load goes to the Log in cmod's Settings as a warning, with no toast. It is logged once, in the first session that loads the rules after it broke.
- A reply that still breaks a rule after its rewrite ends the turn, and its findings go to the Log as a warning, with no toast.

## [0.16.0]

### Changed
- A rule that throws or times out refuses the call it covers by default, as Kubernetes admission webhooks do in v1. A rule sets `failurePolicy: 'ignore'` to let the call through with a note, as before.

## [0.15.0]

### Added
- A rule's `failurePolicy` decides what happens when the rule throws or times out. `ignore`, the default, lets the call through with a note, as before. `fail` refuses the write, command, reply, or commit at the rule's severity, so a guard with a broken setup no longer lets the calls it guards through.
- A script rule's `matchConditions` run before `create`, so a rule whose setup breaks refuses only the calls it is about.
- A rule that fails never refuses a write to a rulebook config or rule file, so a broken rule can always be fixed.

## [0.14.8]

### Fixed
- rulebook runs on cmod 20.21.9, so right after an install its setup reads the session's real metadata, and a call that reaches rulebook while it installs waits for it instead of failing with "is installing".

## [0.14.7]

### Fixed
- A reply rule reads which session wrote the reply from `context.call`, as a tool-call rule does, so a rule meant for one session no longer refuses every other session's replies.
- An idle session checks who runs the rulebook server once a minute instead of every 5 seconds, so it spends less CPU while nothing happens.

## [0.14.6]

### Fixed
- rulebook no longer repaints the conversation when nothing it draws changed, so an idle session redraws less.

## [0.14.5]

### Fixed
- rulebook runs on cmod 20.13 and needs cmod 20.13.0 or later. An idle session no longer spends 4.3% of a core polling for Skill, file, and agent changes.

## [0.14.4]

### Fixed
- A tool result whose folder is gone, as when a command removes its own worktree, records nothing instead of logging a failure.
- rulebook runs on cmod 20.10 and needs cmod 20.10.0 or later. It no longer logs "cmod is installing" while the cmod plugin starts.

## [0.14.3]

### Fixed
- The rulebook server frees the syntax trees of the files it checks. It held 8.3 GB after a day of checks, with a 42 GB peak. After an hour of checks it holds 500 MB, with a 627 MB peak.

## [0.14.2]

### Changed
- rulebook runs on cmod 20.9 and needs cmod 20.9.0 or later. A new or forked session's first prompt is checked, a fork starts checking without a 55 second wait, and a fork no longer checks the turn it copied again.

## [0.14.1]

### Changed
- rulebook runs on cmod 20.6 and needs cmod 20.6.0 or later. A session that starts while cmod installs now checks its Board posts, replies, and edits from its first write.

## [0.14.0]

### Added
- rulebook checks each post, reply, and edit an agent writes to cmod's Board, and an error refuses the write. A message in a mod's channel is checked as that mod's message, so an inbox item is `@inbox/<thread>.md`, and any other channel's message is `@board/<channel>/<thread>.md`.

### Fixed
- rulebook's own test gate gives each test that starts rulebook 60 s, so its release passes on a busy Mac. The 0.13.7 setting never applied.

## [0.13.8]

### Changed
- rulebook runs on cmod 20.4 and needs cmod 20.4.0 or later. Every rule, refusal, and subagent check works as before.

## [0.13.7]

### Fixed
- rulebook needs cmod 20.3.0 or later. On cmod 20.2, rulebook 0.13.6 could install and then check no edit and no reply, because only cmod 20.3.0 lets a check ask cmod before a tool runs or a turn ends.

## [0.13.6]

### Changed
- rulebook runs on cmod 20.3. Every rule, refusal, and subagent check works as before.

## [0.13.5]

### Changed
- rulebook runs on cmod 20 and needs cmod 20.1.0 or later. Every rule, refusal, and subagent check works as before.

## [0.13.4]

### Fixed
- A session start or tool call no longer fails with `$.process.run(env) aborted` when Claude Code killed the environment read another hook started. rulebook reads the environment again for every hook that was waiting on it.

## [0.13.3]

### Changed
- rulebook runs on cmod 19 and needs cmod 18.1.0 or later. Every subagent still sees its rules and has its edits checked, through cmod 19's `sessions.current.agents`.

## [0.13.2]

### Fixed
- A script rule reads a file with no extension in the language its shebang names, as GitHub Linguist does. A `bin/test` that starts with `#!/usr/bin/env bash` parses as Bash, so a `for_statement` visitor runs on it, where the file parsed as a plain `Document` and no rule for its language ran.

## [0.13.1]

### Changed
- Only a markdown file is a Prompt. A code or text file a Claude.md imports, such as `@src/schema.ts` or `@notes.txt`, is no longer checked with the rules for Prompts.
- `rulebook check` of a file that is not markdown never reads the project's Claude.md files. A check of a `.sharp` file in a project with 2,000 Claude.md files answers in 27 ms where it took 353 ms.

## [0.13.0]

### Changed
- The Claude Code mod asks the shared rulebook server directly, instead of starting `rulebook hook` for each tool call and turn end. A check costs 4 ms less CPU and answers 4 to 7 ms sooner, and `rulebook hook` answers every other harness as before.
- A turn end asks the engine one `stop` question, which checks the reply and then the finish, in place of the `text` and `finish` questions.
- `rulebook check` of files, `--stdin-file-path`, and `--command` ask the shared server, which keeps the project's rules loaded. A one-file check answers in 18 ms where a fresh engine took about 200 ms, and a command or message check, such as each inbox item, in under 10 ms where it took 80 to 120 ms. A full check, `--staged`, and `--ci` still start a fresh engine, so a run over the whole project never slows the checks of an agent's writes.

### Fixed
- A `Command`'s `folder` is the absolute folder the command runs in, from the tool call's folder, with `~` and `$HOME` read as the home folder. It was the folder as the line wrote it, `''` for the folder the line starts in, so a rule that resolved it read the folder of whichever process ran the check: the project in `rulebook check`, and another folder in the shared server, which let a Python heredoc write through a rule that refused it on the command line.

## [0.12.1]

### Fixed
- Each session's checks read its own session. The shared server kept the environment of the session that started it, so a rule that read `CLAUDE_CODE_SESSION_ID` judged every session by that first one, such as letting a commit through because another session typed `/commit`. The server now starts with only `HOME`, `PATH`, `TMPDIR`, the locale and login names, and the `RULEBOOK_` and `XDG_` names.
- The server finds the Jev key under the caller's `XDG_DATA_HOME`.

## [0.12.0]

### Added
- `rulebook` is now a Rust program, and the TypeScript engine runs inside it as one warm server every session and harness shares. A hook answers in about 10 ms, where `rulebook claude-hook` took 800 to 970 ms, because each call started a fresh Bun and loaded every config and rule.
- `rulebook hook <event> --harness <name>` answers the hooks of Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot CLI, Windsurf, Amp, OpenCode, and Antigravity, each in its own output form. When rulebook cannot check a call, the call goes through and the harness shows why, and `RULEBOOK=0` turns every hook off for one process.
- `rulebook init` writes a `rulebook.config.ts` and each harness's hooks, `--git-hook` adds `rulebook check --staged` to the pre-commit hook, and `--ci` writes a GitHub workflow. `rulebook uninstall` removes only what `init` wrote.
- `rulebook status` shows the engine, the hooks, and how often each rule fired. `rulebook log` lists each refusal, ask, warning, shadow finding, and approval. `rulebook doctor` checks the engine, the config, the rules, and every hook. `rulebook completions <shell>` prints a completion script.
- `rulebook approve <command or path>` lets one refused call through once, within 10 minutes by default, without turning its rule off. The built-in rule `rulebook/no-self-approval` refuses an agent that runs it.
- The same refusal again in one session says which attempt it is, so an agent stops sending the same call.
- A rule's `severity` can be `shadow`. A shadow finding refuses nothing and is logged, so you see what a rule would refuse before you turn it on.
- A rule's `fix` shows under each of its findings, such as `fix: Open an issue and link it instead.`
- A `.yml` rule holds one of four checks besides `rule`. `command` matches shell commands as cmod's command patterns do, with `!` to leave a command out. `regex` flags each line it matches. `finish` refuses the end of a turn whose last edit came after the last passing run of a command, such as `bun test`, which a new message, `@finish`, carries. A rule with only `files` refuses every agent write to them.
- A `.yml` rule lists `valid` and `invalid` examples, and `rulebook check` fails a rule that flags a valid example or misses an invalid one, and a valid command another rule refuses.
- `rulebook check --ci=<base>` fails on each rule weaker than at `<base>`: deleted, turned down or off, made manual, covering fewer files, or no longer flagging an invalid example. A config's `rules["<id>"].reason` says why, and the change passes as a warning.
- `recommended` turns on four Prompt rules as warnings: `rulebook/broken-links`, `rulebook/stale-references` for paths, scripts, and make targets that do not exist, `rulebook/toolchain-contradictions` for a package manager the lockfile contradicts, and `rulebook/duplicate-instructions` for a paragraph a Claude.md above already says. `rulebook/unchecked-claims` flags each absolute instruction no rule checks, once a config turns it on.
- `recommended` covers the guidance files of every harness: `AGENTS.md`, `GEMINI.md`, `.cursor/rules`, `.clinerules`, `.windsurfrules`, `.github/copilot-instructions.md`, and the `rules`, `agents`, `commands`, and `skills` folders of `.claude`, `.agents`, `.amp`, `.windsurf`, and `.gemini`.
- `brew install heyJordanParker/rulebook/rulebook` installs the program without cmod. Each release points `Formula/rulebook.rb` at its builds.
- `docs/` documents installation, configuration, rules, commands, the Claude Code mod, how the server works, and releasing, and the README links every page.

### Changed
- `rulebook claude-hook` is gone. Claude Code and Codex run `rulebook hook PreToolUse --harness claude` or `--harness codex`, which `rulebook init` writes.
- The engine lives in `engine/` and is still the npm package `@cmodjs/rulebook`. `cli/` holds the Rust program.
- The Claude Code mod runs `rulebook hook` for each event it checks, the way Claude Code's own hooks do, so a session with the mod and one hooked by `rulebook init` get the same answers. Claude Code gets a refusal as `permissionDecision: deny`, a rule that did not run as a `systemMessage`, and a turn-end refusal as `decision: block`.
- A turn end refused once still checks the rewrite, and a rewrite that still breaks a rule ends the turn with the refusal shown to you.

### Fixed
- A rebuilt `rulebook` never asks a server an older engine runs. The server's socket names the engine's build, where before a server from an earlier build of the same version answered without the newest questions.
- `rulebook approve`, `log`, and `status` read the state the engine writes. They ask the engine, where before the program and the server could each pick a different state folder.
- A `rulebook/examples` finding for an invalid example points at its line under `invalid:`, where before it pointed at the same text under `valid:`.

## [0.11.0]

### Changed
- A probe is now a rule test, the name Semgrep, ast-grep, and ESLint give it. The config key `probes` is now `tests`, so rename it in each `rulebook.config.ts`, and move the files if you like, such as `probes/` to `tests/`. A config that still says `probes` fails and lists the keys.
- A `rulebook-expect` comment outside a rule test is flagged as `rulebook/expect-comments`, where before it was `rulebook/pins`. Its messages now name the `rulebook-expect` comment instead of a pin.

## [0.10.1]

### Fixed
- A write is still checked when the session that runs the rulebook server ends mid-check. The mod sends the check once more, to the server's new copy, where before the write landed unchecked.
- An agentic rule starts when many files are checked at once. rulebook passes the rule's Skill to `claude -p` as its prompt, where before Claude Code stopped waiting for stdin after 3 s and the rule did not run.
- The README no longer promises that a commit or a push runs the `manual` rules. Every `rulebook check` runs them, and `--skip` picks the rules each place leaves out.

### Changed
- The mod bundles `@cmodjs/core` 8.3.1.

## [0.10.0]

### Added
- A rule's `severity` can be `ask`. An `ask` finding on an agent's write or tool call makes Claude Code ask you before the call runs, with the finding as the reason, the way Claude Code's own `ask` permission does. A commit, `rulebook check`, and a reply have nobody to ask, so there `ask` refuses as an error does. `rulebook claude-hook` answers it with `permissionDecision: ask`.
- Every kind of rule takes `metadata`, a map of any keys, such as `{ mode: 'propose' }`. rulebook never reads it and passes it to other mods with the rule. `rulebook inspect rules` lists each rule's `severity` and `metadata`.
- The rulebook mod provides the cmod interface `rulebook/Rules` in each session. Another mod lists the rules of a folder with `rules(folder)`. Its `beforeCheck` listener answers rule settings before each check of an agent's write, tool call, or reply, and rulebook merges them over your configs for that one check. So a mod such as Modes can run only the rules of the mode each agent is in.

### Changed
- The mod bundles `@cmodjs/core` 8.0.0 and needs cmod 8.0.0 or later. `/rulebook` shows its results as a view beside the session.
- The mod declares `"approve": true`, which asking you before a call needs. Anthropic's plugin directory does not list a mod that can approve a call.

## [0.9.0]

### Added
- A script rule reads the file before the write as `context.previous`, the text on disk before an edit and the `HEAD` text in a commit, in the shape of `context.sourceCode`. It is absent for a new file and in a full `rulebook check`. So a rule about the whole file, such as a length cap, refuses only a write that makes the file worse, and a file that already breaks it can still be shortened or reverted.
- A probe pin with nothing after it but blank lines expects its rule to flag the whole file, so a probe proves a rule that reports `context.sourceCode.ast`.

## [0.8.0]

### Added
- A script rule reads the file's syntax tree as `context.sourceCode.ast`, parsed by its extension in TypeScript, TSX, JavaScript, HTML, CSS, PHP, Python, Bash, Lua, JSON, YAML, TOML, Markdown, or Rust, so one rule can tell a call from a string that names it, in every language at once.
- A visitor named for a node kind, such as `call_expression`, runs for each node of that kind in file order, and never runs in a language that lacks the kind. A visitor that names no node kind of any language stops the rule with an error that names it.
- `context.report({ loc: { start: { line, column } } })` flags any line, as in ESLint.
- Pattern rules and script rules read Rust.

### Changed
- A script rule reads the file the way an ESLint rule does. Change each rule:
  - `context.text` and `context.lines` are `context.sourceCode.text` and `context.sourceCode.lines`, and each line is its text.
  - A `Line(line)` visitor is a loop over `context.sourceCode.lines` inside `create` that reports `{ loc: { start: { line: index + 1, column } } }`. `isInCodeBlock` is gone: find a Markdown file's code blocks with `context.sourceCode.ast.findAll({ rule: { kind: 'fenced_code_block' } })`.
  - A `Document(document)` visitor is a check inside `create` that reports `{ node: context.sourceCode.ast }`, which refuses a write whatever lines it changed.
  - `context.commands` and `context.shell` are `context.sourceCode.ast`, a `Shell` with `commands`, `reads`, `writes`, `fetches`, and `isFullyParsed`, in a `@command`. The `Command` visitor is unchanged.
  - `context.path` is `context.filename`, the file's absolute path or its `@` name.

## [0.7.0]

### Added
- A `Command` knows its `runner`, the index of the command that runs it, such as `sudo`, `xargs`, `find -exec`, or `bash -c`. It is absent for a command the shell runs itself, `$(…)` and `( … )` included, so a rule tells `rm x` from `sudo rm x`.

## [0.6.0]

### Added
- rulebook checks every shell command an agent runs, on Claude Code and on codex, as `@command`. A rule visits each program the command runs as a `Command`, with its `program`, `args`, and `folder`, even inside `sudo`, `env`, `bash -c`, `$(…)`, or a pipe, so it never parses the command text itself.
- A script rule reads the tool call it checks as `context.call`: the tool, its input, its folder, and the session and agent that make it, so a rule can refuse a write by one agent and allow it for another.
- rulebook checks NotebookEdit calls as it checks Edit, Write, and MultiEdit, and codex's `apply_patch` calls through `rulebook claude-hook`. A write whose result rulebook cannot compute, such as an Edit whose `old_string` the file does not hold, is checked with no text, so a rule that reads `context.call` judges every write.
- A rule's `Line` knows `isInCodeBlock`, so a prose rule leaves Markdown code blocks alone.

### Changed
- A script rule is laid out as an ESLint rule. `create(context)` returns a visitor for each kind of node it checks, `Document`, `Line`, or `Command`, and a visitor flags a node with `context.report({ node })`. Change each rule:
  - `check: ({ lines }) => lines.flatMap(…)` is `create(context) { return { Line(line) { if (…) context.report({ node: line }) } } }`.
  - A finding's `message` moves to the rule's one `message`, and a rule without one shows its `description`. A rule that needs two messages is two rules.
- The keys are ESLint's:
  - a rule's and a config's `paths` is `files`
  - `level` is `severity`, and `'warning'` is `'warn'`, in a rule, a config's `rules` setting, and `existingErrors`
  - an agentic rule's `metadata` keys sit at the top of its frontmatter
- `runs` is `always` or `manual`. `runs: 'commit'` is gone: an agent's write runs only the `always` rules, and every `rulebook check`, `--staged` included, runs both, so a slow rule runs `manual` and a pre-commit hook or CI runs it.

## [0.5.0]

### Changed
- rulebook's commands and flags are Biome's, so `rulebook check` works the way `biome check` does. Change each call:
  - `rulebook [files...]` is `rulebook check [files...]`.
  - `rulebook commit` is `rulebook check --staged`, so a pre-commit hook runs `exec rulebook check --staged`.
  - `rulebook text <@name>` is `rulebook check --stdin-file-path=<@name>`. It prints the refusal or the note an agent reads and exits 1 on a refusal, and a path that names a file checks stdin as the text that file will hold.
  - `--json` is `--reporter=json`. A full, staged, and stdin check each print `{ reports, failures }`.
  - `--static` is `--skip=agentic`. `--skip` also skips a rule, every rule of a plugin or rule folder, or a linter, and repeats.
  - `rulebook rules` is `rulebook inspect rules`.
  - `rulebook hook` is `rulebook claude-hook`, so change the command in `.claude/settings.json`.
- `rulebook edit` is gone. `rulebook claude-hook` checks the same Edit, Write, and MultiEdit calls.
- The mod starts its server as `rulebook __run_server`, which the help leaves out, as Biome leaves out its own.

## [0.4.0]

### Added
- `rulebook commit` checks every commit as the git pre-commit hook. It reads each staged file from the staging area, checks it against its committed text the way an edit is checked, and refuses the commit only for an error on a line the commit wrote, so another agent's unstaged work and errors already in a file never refuse it.
- The project's linters check the whole commit: each listed linter that covers a staged or deleted file runs over a copy of the commit's tree and of `HEAD`'s tree, and the commit is refused for each error it adds, such as a type error in a caller the commit never touched.
- `runs: commit` runs a rule on every commit and every full run, never on an edit, for a check too slow for every write.
- `linters: ['pint']` runs Laravel Pint on every PHP write without touching the project folder, and names each fixer Pint would apply.
- `linters: ['tsc']` type-checks the whole project with `tsc -b --noEmit` on every commit and full run.
- A script rule's `check` receives `root`, the project root's absolute path, so it can read other project files, ask git about uncommitted work, or run a program, as a git hook can.
- Biome checks what `biome check` checks: formatting, as `biome/format` on the first line Biome would change, and assists such as `biome/assist/source/organizeImports`, beside its lint rules. Biome's config turns each one off.
- `programs` names the command that runs a linter, such as `{ mago: ['bun', 'scripts/mago.ts'] }`, so a project's own wrapper can set the linter's arguments and environment, or build what it reads first.
- `rulebook hook` checks the tool calls of every Claude Code session in a project from its `.claude/settings.json`, with no cmod: it refuses an Edit, Write, MultiEdit, or message tool call a rule's error flags.
- A script rule gets a tool call's fields one by one as `input`, such as a Bash call's `command`.
- `rulebook commit` runs a linter when the commit changes only its config or a baseline its config names.
- Mago covers the extensions `mago.toml` lists in `source.extensions`, such as `.phtml`, as well as `.php`.
- oxlint reads `oxlint.config.ts`, `oxlint.config.mts`, and `.oxlintrc.jsonc` as well as `.oxlintrc.json`.

### Changed
- rulebook checks any file a rule covers, code as much as docs. A script rule's `check` now receives a `CheckedFile`, the type `PromptFile` was.
- `mago analyze` runs only over the whole project, on a commit and a full run, as `tsc` does. A PHP write runs `mago lint` alone, so it no longer waits on a whole-program analysis, which took 37 to 105 s on one write in a large project.

- A rule with no `paths`, in a project whose configs list no `paths`, is named as a rule that checks no file in `rulebook rules`, a full run, and a commit, instead of checking nothing silently.
- A whole-project linter failure reads `tsc did not run: ...`, without `on .`.
- The README opens with a project setup for code rules, linters, and the commit hook, kept in a `.githooks` folder the repository holds.

### Fixed
- `existingErrors: 'error'` refuses a commit for an error a staged file already had, as it refuses an edit.
- A Mago issue at or above the `minimum-fail-level` of `mago.toml`'s `[linter]` or `[analyzer]` is an error, so rulebook refuses what `mago` itself fails on. Every Mago level below `error` was a warning before.
- A project with Mago extensions gets Mago's findings. rulebook read each finding's file from a field extension findings leave out, so every such run failed with "mago did not run".

## [0.3.0]

### Added
- An agentic rule with `model: jev` runs on Jev, TypeSafe's decision model, instead of Claude Code. Jev answers in under a second, where a Claude Code subagent takes seconds to minutes. On a 7-line file, a metaphor rule took 0.8 s on Jev and 13.0 s on Claude Code's `haiku`, and both flagged the same lines. A line passes when Jev gives it a probability of following the rule of at least `metadata.threshold`, 0.7 unless the rule or a config sets it. A config's `model` setting moves any agentic rule to Jev or back. A Jev rule reads your TypeSafe API key from rulebook's cmod secret, which `cmod secret store rulebook jev` stores from stdin.

### Changed
- The mod bundles `@cmodjs/core` 6.0.2 and needs cmod 6.0.0 or later.

## [0.2.5]

### Changed
- `npm install @cmodjs/rulebook` installs the newest version again. A rerun of the 0.2.3 release published 0.2.3 after 0.2.4, and npm tagged it `latest`. A release run for an older version than the one on `main` now releases nothing.

## [0.2.4]

### Changed
- The mod bundles `@cmodjs/core` 5.13.1 and needs cmod 5.13.1 or later, so a busy session start no longer runs a rulebook check past the 10 seconds Claude Code gives a hook.

## [0.2.3]

### Changed
- A rule file that fails to load shows one warning toast, in the first session that loads the rules after it broke, whatever number of sessions and projects you run. It shows again only once a load found it fixed and it broke again. Before, every session showed it once, so 30 sessions showed it 30 times, each at a time no one could predict.
- A rule or linter that did not run on a write goes to the Log in cmod's Settings as a warning, beside the note the agent reads. Before, it showed a warning toast in each session it happened in.
- After a rulebook config or rule file changes, a session loads the rules again at its next check, instead of every open session asking `rulebook serve` at the same moment.
- The `rules` answer of `rulebook serve` lists each failure only the first time, until a listing of the same project no longer holds it. `rulebook rules` still lists every failure.
- The mod bundles `@cmodjs/core` 5.13.0 and needs cmod 5.13.0 or later, so a session start that cmod answers late is a warning in the Log, never an error.
- Each push to `main` with a new version releases the mod and the `rulebook` programs on GitHub, and publishes `@cmodjs/rulebook` to npm, from GitHub Actions.

## [0.2.2]

### Changed
- `recommended` makes every CLAUDE.md, CLAUDE.local.md, AGENTS.md, and `.claude/` rule, agent, command, and Skill file a Prompt, so a config that only extends `recommended` checks them. Before, it checked nothing until a config listed `paths`.
- Each rulebook warning, such as a rule that fails to load or a linter that did not run, shows once per session. Before, it showed again each time the rules reloaded and on every write it touched.
- Two builds of one checkout at once no longer fail each other.
- The README starts with an install section and a quick start that reaches a first refused write, and says what rulebook runs and what leaves your machine.
- The released programs no longer hold the folder they were built in.
- `rulebook --help` lists `--version`.

## [0.2.1]

### Changed
- A rule file that fails to load, such as one without a `description`, checks nothing, and every other rule keeps checking. Each session shows its failure once, as a warning, and a full `rulebook` run lists it and exits 1. Before, one broken rule failed every check in every session that loaded it.
- The mod bundles `@cmodjs/core` 5.11.0.

## [0.2.0]

### Changed
- plint is now rulebook. The program is `rulebook`, the package is `@cmodjs/rulebook`, the slash command is `/rulebook`, and the repository is `heyJordanParker/rulebook`.
- The configs are `~/.config/rulebook/rulebook.config.ts` and a project's `rulebook.config.ts`, and a probe pin is `rulebook-expect`. rulebook reads no `plint.config.ts` and no `plint-expect` pin, so rename yours.
- A rule is one file, at any depth of its rule folder, and its path is its name: `rules/writing/block-em-dashes.ts` is `global/writing/block-em-dashes`. A config setting or a probe pin that names a moved rule's old name fails and names it.
- An agentic rule is one `.md` file named for the rule, holding what its `SKILL.md` held without `name` and `context`. Move each `<name>/SKILL.md` to `<name>.md` and remove those two keys.
- Every rule has a one-line `description`, the Rule in plain words, such as "Don't write em dashes." A rule without one fails to load.
- `runs` is `always` or `manual`, in rules and in config settings. Change each `runs: edit` to `runs: always`.
- The config's `timeout` replaces `editTimeout` and is every agentic rule's default, 30 000 ms. An agentic rule's `metadata.timeout`, or a config setting for one agentic rule, sets its own. The agentic rules of one file share one deadline, the longest `timeout` among them, which starts when they start. Every agentic rule of a run starts at once. A `rulebook` run no longer gives every agentic rule 10 minutes, so give a slow manual rule the `timeout` it needs.
- A rule's `paths` decide what it checks: any file, not only a Prompt. A rule without `paths` still checks every Prompt. An edit to any file a rule covers is checked, and a full run checks each file a rule covers, except a binary file.
- A refusal names what it refused, never the program: `Edit to <path> refused.`, or the message, such as `Reply refused.` or `Inbox refused.`. Each finding quotes the line it flags.
- `rulebook edit` answers `failures` and `findings` every time, and `{ failures: [], findings: [] }` for a file no rule covers.
- The `rulebook/imports` message names the missing file, and the line it quotes shows the import.
- An edit's refusal or note lists only the findings on lines the edit wrote, by a line diff of the file before and after, so a written line counts even when the same text sits elsewhere in the file. The findings already in the file collapse into one line, such as "183 more warnings in this file were there before this edit. `rulebook palette.mjs` lists them." An edit that adds and removes more than 1,000 lines in all counts every line as written, so a rewrite of a large file answers in a fraction of a second.
- The count line says "in N files", in the terminal and in the Sidebar, because a run counts every file a rule covers.
- Each file is checked with the global config and the nearest `rulebook.config.ts` in its folder or a folder above it, the way ESLint 10 and oxlint find theirs, so a nested package holds its own config. Only that one project config applies to the file. A full run checks each file with its own nearest config.
- rulebook turns on no rule by itself. `rulebook/imports` runs only when a config extends `recommended`, so add `extends: [recommended]` to your global config to keep your Claude.md imports checked.
- A config's `paths`, and its rules' `paths`, are relative to the config's folder. The global config's paths, and those of a config outside the project, stay relative to the project root.
- `rulebook rules` lists the rules of each folder that holds a `rulebook.config.ts`, and the mod shows each file the rules of its nearest folder.
- A full run lints a file outside every linter config folder with the linter's own defaults, as an edit does, and lints each file only with the linters its own configs list.
- Every session's checks go to one `rulebook serve` on the computer, which keeps each project's configs, rules, and parsers loaded, so a write, a turn-end reply check, and a checked tool call each take a fraction of what a fresh `rulebook` process takes. A changed config or rule file applies to the next check, and so does a plugin folder or `extends` file a config names, once it appears or is fixed, so a config that failed on a missing or broken one answers again. A server that is down fails each check with an error toast.
- A write's Stylelint check runs Stylelint in process, with the same findings its command line gives. A Stylelint failure now reads as its message, with no stack trace.
- A later `rules` setting merges over an earlier one key by key, as ESLint merges its rule settings, and a level written as a string sets only `level`. A project's `'warning'` keeps the `runs` or `paths` the global config gave the rule.
- A script rule with a key rulebook does not read, such as a misspelled `levle`, fails to load and names the key.
- A rule that reads `text` of a Claude.md flags the same line as one that reads `lines`, because `text` keeps a blank line for each line Claude Code removes.
- A write through a symlinked folder, such as `~/.claude/rules`, is checked as a write to the file the link reaches.
- A probe skips each pin of a rule the run leaves out, such as a `runs: manual` rule's pin in an edit or a `--static` run. A pin that names no rule still fails.
- A config, rule, or `extends` file that does not parse fails and names the file.

### Added
- Messages: a rule covers the agent's final reply with `@reply`, and any message a mod checks by name, such as `@inbox/**` for each item the inbox checks with `rulebook text`, with no config naming the mod. A config's `messages` let rulebook find a message by itself: `tools` checks each matching tool call as `@<name>`, and `folder` makes a full run check each file under that folder as `@<name>/<path>`. A glob that starts with `@` matches only a message, so `**` never covers one.
- `rulebook text <@name>` checks the message on stdin and answers as `rulebook edit` does. A full run also checks each file in every message `folder`.
- `extends` in a config pulls in other configs: paths relative to the config, with `~` read as the home folder, and config objects from packages, such as `recommended` from `@cmodjs/rulebook`. The global config merges first, then each `extends` entry from left to right, then the config's own keys, and a later `rules` setting turns an inherited rule off or down. An `extends` path that names no file fails and names it. A Claude Code plugin's rules, and the tool calls and folders its `messages` name, apply only when a config extends its `rulebook.config.ts`.
- A finding without a `message` shows its rule's description.
- Agents read each rule's description before they can break it. A rule whose `paths` cover every file (`**`) or a message (a path that starts with `@`) reaches every agent as its session starts, after each compaction, and as each subagent starts. A rule for some files, and a rule with no `paths`, reaches an agent with its first read or write of a file it covers. Each agent reads each description once per context.
- `rulebook rules` prints each rule that is on, with its id, description, and the paths it covers, and each registered message with the tools that send it, as JSON.
- `rulebook serve` answers `edit`, `text`, and `rules` as `POST /edit`, `/text`, and `/rules` on a Unix socket, with the JSON the commands print, and prints `unix:<socket path>` first.
- The main agent's final reply is checked before its turn ends. An error keeps the agent from stopping once per turn, and it writes the whole reply again. A rewrite that still breaks a rule ends the turn, and its findings show as a warning toast. A subagent's answer is never checked.
- A tool call that a config's `messages` `tools` match, by any agent, is checked as that message before it runs, with the text of every field it sends. An error refuses the call.
- Pattern rules: a `.yml` rule matches files with an ast-grep rule, in TypeScript, TSX, JavaScript, HTML, CSS, PHP, Python, Bash, Lua, JSON, YAML, TOML, or Markdown, and flags each match at its first line.
- Linters: `linters: ['oxlint', 'biome']` in any config runs those linters on every write, on the text it will leave, before it lands, with the project's own config and baseline: Mago (`mago.toml`, lint and analyze), oxlint (`.oxlintrc.json`), Biome (`biome.json`, lint only), Stylelint (`stylelint.config.*` or `.stylelintrc*`), ruff (`ruff.toml` or `[tool.ruff]`), selene (`selene.toml`), and shellcheck on every shell script. A linter no config lists never runs, and the lists of every config add up. A listed linter with no config file of its own runs with its own defaults, so a linter the global config lists runs in every project.
- Every finding a linter reports joins the same answer as `<linter>/<rule>`: an error refuses the write, and everything else, such as Mago's notes and help and shellcheck's info and style, is a warning. An error on a line already in the file is a warning too. The config's `timeout` also bounds each linter run.
- rulebook brings its own oxlint 1.86.0, Biome 2.6.4, and Stylelint 17.15.0, built into the program, and runs the project's own copy in `node_modules` when it has one. Mago, ruff, selene, and shellcheck run from the project's copy or `PATH`, and a missing program lands the write with a note that names it.
- A full `rulebook` run runs each listed linter once over its project and lists its findings with the rest.
- `rulebook/no-suppressions` bans the comments that silence a linter's rule: `oxlint-disable` and its `eslint-disable` forms, `biome-ignore`, `@mago-expect` and `@mago-ignore`, ruff's `noqa`, `shellcheck disable=`, `stylelint-disable`, and `selene: allow(`. It is off until a config turns it on with `rules: { 'rulebook/no-suppressions': 'error' }`, and it checks every file with an extension a linter covers or with no extension. A suppression already in the file is an existing finding.

## [0.1.0]

### Added
- Every Edit, Write, and MultiEdit of a Prompt, by any agent or subagent, is checked before it runs. An error refuses the edit with the rule, the line, and the fix. A warning lets the edit land with a note.
- Static rules as TypeScript files, and agentic rules as Skills that run the way Claude Code runs any forked Skill, with their `agent`'s tools, model, and preloaded Skills.
- The `@cmodjs/plint` package, which gives a project the rule and config types and the `plint` command.
- `~/.config/plint/plint.config.ts` for rules that apply to every project, and a project's `plint.config.ts` for its own rules and levels.
- `metadata.runs: manual` keeps a slow rule off edits. `plint` in a terminal and `/plint` in a session run every rule.
- Probes with `plint-expect` pins prove each rule still flags what it should, and nothing else.
- The write-rule Skill, which teaches Claude to write a rule and its probe.
