# How it works

## One server checks every session

One rulebook server checks for the whole computer. Every `rulebook hook`, `rulebook check` of files or stdin, `rulebook inspect rules`, `status`, `log`, `approve`, and `doctor`, and the Claude Code mod, reach it over its Unix socket, `$TMPDIR/rulebook-<uid>/server.sock`, and starts it when none runs, so a hook answers in about 10 ms where a fresh process took 800 to 970 ms. Every installed version shares that one server. The server's version, build time, and process id stand in `server.lock` beside the socket. A program newer than the running server ends it, once it has answered the checks it holds, and starts its own, and an older program asks the newer server. With `RULEBOOK_ENGINE`, a program shares a server only with others that set it, in `$TMPDIR/rulebook-<uid>-source/`, and the build time is the newest change to its source files. The server stops after 30 idle minutes. It keeps each project's configs, rules, ast-grep parsers, and Stylelint loaded in that project's own worker, so a check skips the load a fresh `rulebook` pays. A changed config or rule file, or a new config on the way up from the file, replaces that project's worker before the next check, so an edit to a rule applies to the next write. So does a plugin folder or `extends` file that a config names, once it appears or changes, so a config that failed because one was missing or did not parse answers as soon as it is fixed.

The worker also keeps the set of files the project's CLAUDE.md files import, so an edit to an existing file skips the walk over every file of the project. A changed, new, or deleted CLAUDE.md, rules link, or import that the walk read replaces the worker too, and so does a CLAUDE.md or rules file a checked write creates, once the write lands, so the next check walks again. A CLAUDE.md created outside any checked write, such as by `git checkout`, counts at the next worker replacement. So does an approval of imports from outside the project in `~/.claude.json`, because Claude Code writes that file so often that watching it would replace the worker before nearly every check.

These are the medians of 20 checks, a fresh `rulebook` process against the server, measured while other sessions held the computer's 1-minute load average at 31 to 33, and at 19 for the edits to an existing file:

| Check | Fresh process | Server |
| --- | --- | --- |
| A Write no rule covers | 41.1 ms | 1.1 ms |
| A Write to a CLAUDE.md | 45.2 ms | 0.9 ms |
| A turn-end reply check | 39.3 ms | 0.5 ms |
| An edit to an existing file, 485-file repository | 52.9 ms | 0.6 ms |
| An edit to an existing file, 29,618-file repository | 628.3 ms | 0.5 ms |

`rulebook check <file>` on one TypeScript file of a 44-rule project took about 200 ms in a fresh engine and 18 ms, the mean of 30 runs, through the server. `rulebook check --command <line>` took 80 to 120 ms in a fresh engine and under 10 ms through the server.

Bun, Biome, Mago, Pint, ruff, selene, shellcheck, and each agentic rule's Claude Code session start for each write, because none of them lints pending text in process with the findings its own command line gives. A server that cannot start, or a config that fails to load, fails each check and lets the write through, so a broken setup never blocks an agent's work. A rule file that fails to load is skipped, and every other rule keeps checking. Its failure goes to the Log in cmod's Settings as one warning, in the first session that loads the rules after the rule broke, whatever number of sessions and projects you run, and is logged again only once a load found it fixed and it broke again. A linter, or a rule whose `failurePolicy` is `ignore`, that did not run on a write tells the agent in the write's note, and goes to the Log in cmod's Settings as a warning. A rule whose `failurePolicy` is `fail` refuses the write instead. A full `rulebook check`, `--staged`, and `--ci` start their own engine, so a run over the whole project never shares the server's worker with an agent's writes in that project, and CI needs no server.

## What runs and what leaves your machine

A config and a `.ts` rule are code, and rulebook runs them, the way ESLint runs its configs. A session in a project loads that project's `rulebook.config.ts` files and their rules, so open a cloned repository only when you trust its configs.

rulebook sends nothing anywhere by itself. The mod runs the `rulebook` program, which talks to its server over a Unix socket on your computer, and the program starts only `git`, the linters your configs list, and `claude`. Agentic rules are the exception. A Claude Code rule runs `claude -p` with your own Claude Code account, and that session reads the checked file and sends it to Anthropic, as any Claude Code session does. A Jev rule sends the rule and the checked file to TypeSafe's API with your TypeSafe API key.

## Where rulebook keeps its state

The engine alone reads and writes rulebook's state, in `$RULEBOOK_STATE_DIR`, or `$XDG_STATE_HOME/rulebook`, or `~/.local/state/rulebook`:

| Path | What it holds |
| --- | --- |
| `events.jsonl` | Each refusal, ask, warning, shadow finding, and approval, which `rulebook log` and `rulebook status` read. |
| `sessions/<id>.jsonl` | A session's edits and commands, which a `finish` rule checks as `@finish`. rulebook writes it only where such a rule is on. |
| `refusals/<id>.jsonl` | A session's refusals, which count each retry. |
| `types/<folder>/tsconfig.bun-check.tsbuildinfo` | What Bun's last type check of each project folder found, about 2 MB for a large project, so the next check looks only at what changed. It goes once the folder is gone. |
| `slots/*.sqlite` | One empty file for each Claude Code session `rulebook check` may run at once on the computer. A check locks one while its session runs, and the operating system frees it if the check dies. |
| `approvals/*.json` | Each approval `rulebook approve` wrote, until a call uses it or its minutes run out. |
