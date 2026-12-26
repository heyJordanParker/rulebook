# Commands

rulebook's check commands and flags are Biome's, so `rulebook check` works the way `biome check` does. `rulebook --help` and `rulebook <command> --help` describe each one:

```text
rulebook check [files...]                Check every file a rule covers, every Prompt, every rule test, and every pattern rule's examples, or only the files named.
rulebook check --staged                  Check what the next commit records, on the lines it writes. Run it from a git pre-commit hook.
rulebook check --ci=<base>               Check the whole project, and fail on each rule weaker than at <base> without a reason.
rulebook check --stdin-file-path=<path>  Check stdin as the text of the file or message at <path>, such as @reply or @command.
rulebook check --command=<line>          Check one shell command line as an agent's command is checked, without running it.
rulebook check --reporter=json           Print the results as JSON.
rulebook check --profile-rules           Add a table with the time each rule, linter, and step of the check took, the slowest first.
rulebook check --skip=<name>             Skip a rule, a plugin or folder of rules, a linter, or every agentic rule with --skip=agentic.
rulebook inspect rules                   Print the rules on in each folder that holds a rulebook.config.ts, with the files they cover, as JSON.
rulebook init                            Write a config and each harness's hooks, with --harness, --git-hook, and --ci.
rulebook uninstall                       Remove every hook, git hook block, and workflow init wrote.
rulebook status                          Show the engine, the hooks, and how often each rule fired.
rulebook log                             List each refusal, ask, warning, shadow finding, and approval.
rulebook approve <command or path>       Let one refused call through once.
rulebook doctor                          Check the engine, the config, the rules, and every hook.
rulebook hook <event> --harness <name>   Answer one hook event of an agent harness, its payload on stdin.
rulebook completions <shell>             Print a completion script for bash, zsh, fish, elvish, or PowerShell.
```

A full run also checks every file a rule's `files` cover, and every file in each message `folder`, by its @-name. It skips a file that holds a NUL byte in its first 8000 bytes, as git does for a binary file.

A full run also runs each listed linter once over its project, in the linter's own whole-project mode, from the outermost folder that holds its config, and once from the project root with the linter's own defaults for the files no config folder holds, and lists its findings with the rest. So a full run gives each file the findings an edit gives it. Named files list only their own linter findings.

`rulebook check --stdin-file-path=@reply` checks the text on stdin as the agent's reply, and `--stdin-file-path=src/app.ts` checks it as the text that file will hold, with the rules and linters an edit runs. It prints what an agent reads: a refusal, which exits 1, or a note with the warnings, and nothing when nothing is flagged. A refusal names what it refused, such as `Reply refused.` or, for `@fetch`, `Fetch refused.`, and quotes each line it flags. With `--reporter=json`, every check prints `{ reports, failures }`: each checked file's `path`, `findings`, and the `failures` of rules and linters that did not run, and the rule files that did not load.

## Find what makes a check slow

`--profile-rules` adds a table under the findings of any `rulebook check`, on a project, named files, a commit, or one write:

```text
Rule time (4210ms in all, 3300ms of it waits)
   total    avg    min     max  waited  count  rule
  3350ms  838ms  610ms  1240ms  3300ms      4  global/names-are-clear
   620ms  620ms  620ms   620ms  0.00ms      1  bun
   240ms   20ms   10ms    41ms  0.00ms     12  global/no-dead-links
```

The first row is the rule or linter to make faster. A time is the work of the processor plus the time it waited, such as for a model's answer. It never holds the time a check queued for a processor, so a busy computer changes no number. `waited` says how much of the total was waits: a row with a high one gets faster with a faster model, and a row with none gets faster with less work. A `rulebook:` row is a step of rulebook's own.

With the flag, rules and linters run one after the other, so the check can take longer. Rules that ask a model still run beside them, so their waits can overlap. rulebook reads the waits of a linter with `ps`, and the waits of a rule that asks Claude from the times on Claude's messages. A linter's wait shorter than about 0.2 seconds shows as none. So does the wait of a program a rule runs with `Bun.spawnSync`, of a program with a thread that is always ready to run, and of a Claude that was stopped at its timeout. The flag and its table are Biome's.

`/rulebook` in a session runs the same check and lists the results in the Sidebar.

## Check every commit

`rulebook check --staged` checks every file a commit stages, as the commit will record it, with every rule, the `manual` ones too. It reads each file from the staging area, so another agent's unstaged work never decides the result. It refuses the commit only for a rule's error on a line the commit wrote, and counts the findings that were already in those files. A renamed file is checked against its text at its old path. Make it the project's pre-commit hook in a folder the repository holds, so every clone gets it:

```sh
#!/bin/sh
exec rulebook check --staged
```

```sh
chmod +x .githooks/pre-commit
git config core.hooksPath .githooks
```

Git skips a hook that is not executable, and `core.hooksPath` is set once per clone. A project that installs `@cmodjs/rulebook` as a dev dependency runs `exec node_modules/.bin/rulebook check --staged`, so a teammate without cmod commits with the same version.

The project's linters check the whole commit, because a change can also break a file the commit never touched, such as a caller whose type no longer fits. So when a listed linter covers a file the commit stages or deletes, or the commit changes the linter's config or a baseline its config names, `rulebook check --staged` runs that linter over the whole project, on a copy of the tree the commit makes. When that copy has an error, it runs the linter again on a copy of `HEAD`'s tree, and refuses the commit for each error the commit's tree has and `HEAD`'s tree does not, matched by file, rule, and message, so an error the project already had never refuses it. It lists those errors with the rest, under their file:

```text
Commit refused. Fix every error, stage the fix, then commit again.

src/app.ts
  2  error  app/block-console-log  Don't log to the console.
     > console.log(order)

src/checkout.ts
  14  error  bun/TS2322  Type 'string' is not assignable to type 'number'.
      > const total: number = formatTotal(order)

2 errors, 0 warnings in 4 files
```

Git holds neither copy's dependencies, so each copy links the ignored `node_modules`, `vendor`, and `.venv` folders of the working tree, and each ignored folder a `mago.toml` lists in `includes`, the third-party code Mago reads for its symbols, and no other ignored file. Another agent's unstaged work never reaches either copy. rulebook lints one copy after the other, and deletes both when the check ends. In a repository with no commit yet, every error counts.

A linter, or a rule whose `failurePolicy` is `ignore`, that did not run lists why, and lets the commit through, as it lets a write through. A rule whose `failurePolicy` is `fail` refuses the commit. A linter that did not run on `HEAD`'s copy, listed as `HEAD:<config>`, leaves nothing to compare, so each of its errors shows as a warning and none refuses the commit. With `existingErrors: 'error'`, an error a staged file already had refuses the commit too.

## Run the manual rules

An agent's write runs only the rules that run `always`, so a slow `manual` rule never holds up a write. Every `rulebook check` runs it, whoever starts the check: you, a git hook, or CI.

Each place you run rulebook picks its own rules. `--skip` leaves out each rule, rule folder, or linter it names, and `--skip=agentic` leaves out every agentic rule:

```sh
rulebook check --skip=global/require-true-facts
```

A pre-commit hook is one place to run a check. With git 2.54 or later, a hook set in git's config runs beside the project's own hooks, so it fits a repository whose `core.hooksPath` already holds a pre-commit hook:

```sh
git config hook.rulebook.event pre-commit
git config hook.rulebook.command "rulebook check --staged"
```

CI is another. `rulebook init --ci` writes `.github/workflows/rulebook.yml`, which runs `bunx @cmodjs/rulebook@<version> check --skip=agentic --ci=origin/<base branch>` on every pull request, with the version that wrote it. `--ci=<base>` checks the whole project, and also fails on each rule that is weaker than at the commit where the branch left `<base>`: a rule deleted, turned down or off, made `manual`, covering fewer files, checking fewer roles, or no longer flagging an invalid example it flagged there. A config's `rules` setting with a `reason` lets the change through as a warning, for the person who reviews it:

```ts
rules: { 'app/block-todo': { severity: 'warn', reason: 'notes keep TODO lists' } }
```

A project that installs `@cmodjs/rulebook` as a dev dependency runs the same version CI does:

```yaml
name: rulebook
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: oven-sh/setup-bun@v2
      - run: bun install
      - run: node_modules/.bin/rulebook check
```

An agentic rule runs `claude -p`, so CI that has no logged-in `claude` runs `rulebook check --skip=agentic`.

## Approve a refused call, and see what fired

A refusal tells the agent what to fix. When the same refusal comes back in one session, it starts with `Refused again (attempt 2) for the same errors.`, so the agent fixes the call instead of sending it again.

When a refused call is right this once, you let it through without turning its rule off:

```sh
rulebook approve "git push --force"
rulebook approve docs/generated/api.md --within 30
```

The approval lets the next call with that exact command, or that file's write, through once in the next 10 minutes, or the minutes `--within` gives, and then it is gone. The built-in rule `rulebook/no-self-approval`, which `recommended` turns on, refuses an agent that runs `rulebook approve`. It also tells every agent to never go around a wrong rule, and to report it to its owner with the refused call, so name each rule's owner in your CLAUDE.md.

`rulebook log` lists each refusal, ask, warning, shadow finding, and approval in this project, newest last, and `--all` lists every project. `rulebook status` shows whether the engine runs, which harnesses are hooked, and the rules that fired most. Both take `--json`. They read `~/.local/state/rulebook`, or `$XDG_STATE_HOME/rulebook`, which holds the event log, each session's record of edits and commands, and the approvals. rulebook keeps no file or command text there beyond the command line or path a rule refused.
