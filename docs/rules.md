# Rules

A rule is one file in a rule folder, at any depth. Its path in the folder is its name: with `plugins: { global: './rules' }`, `rules/writing/block-em-dashes.ts` is `global/writing/block-em-dashes`, so moving a rule renames it. Every rule has a `description`, the Rule in one line of plain words, and rulebook refuses to load a rule without one.

A rule's `files` decide what it checks, as ESLint's `files` do. Each entry is a glob for any file, or a message named with `@`. A file glob is relative to the folder of the config that declares it: the config whose `plugins` names the rule's folder, or the config whose `rules` setting gives the rule new `files`. The global config's globs, and those of a config outside the project, are relative to the project root. `@reply` is the agent's final reply, and `@command` is each shell command an agent runs. Any other `@` name covers a message a config's `messages` names, such as `@fetch`, or a message a mod checks by that name with `rulebook check --stdin-file-path=@<name>/<id>.md`, so a rule covers a mod's messages without any config naming the mod. Each post, reply, and edit an agent writes to cmod's Board is checked as the message it writes: a write to a mod's channel, `<mod>:<path>`, as `@<mod>/<path>/<thread>.md`, and a write to any other channel as `@board/<channel>/<thread>.md`. A new post's thread is `new`. A glob that starts with `@` matches only a message, and any other glob only a file, so `**` covers every file and no message. A rule without `files` checks every Prompt, and when no config lists `files`, a full run, a commit, and `rulebook inspect rules` name it as a rule that checks no file.

```ts
files: ['**', '@reply', '@command', '@fetch']
```

A rule's `roles` decide whom it checks. cmod gives each agent its roles, and a rule with `roles` checks only a session that holds one of them. A rule without `roles` checks every session:

```ts
roles: ['builder', 'reviewer']
```

A subagent is checked for its own agent's roles, never for those of the agent that started it. A commit, `rulebook check`, and an agent in a harness without cmod hold no role, so a rule with `roles` checks nothing there. Its examples and rule tests still run.

A rule has one `message`, the text each finding shows, the way an ast-grep or Semgrep rule carries one message. A rule without one shows its `description`. A rule that needs two messages is two rules, so each stays small. `fix` is one line that shows under each finding, such as `fix: Open an issue and link it instead.`, the command or change that clears it.

`severity` is `error`, the default, `warn`, `ask`, or `shadow`. An `ask` finding on an agent's write or tool call makes Claude Code ask you before the call runs, with the finding as the reason, the way Claude Code's own `ask` permission does. Every other harness, a commit, `rulebook check`, and a reply have nobody to ask, so there `ask` counts as `error`. A `shadow` finding refuses nothing and tells the agent nothing. `rulebook log` lists it, and `rulebook check` counts it, so you see what a new rule would refuse before you turn it on.

A rule's `metadata` is a map of any keys, such as `{ mode: 'propose' }`. rulebook never reads it. It passes it to other mods with the rule, so a mod can group rules by its own keys.

The file's extension picks the kind of rule.

## Pattern rules

A pattern rule is a `.yml` file. Its keys are `description`, `message`, `fix`, `files`, `roles`, `severity`, `runs`, `failurePolicy`, `metadata`, `valid`, `invalid`, and one check: `rule`, `command`, `regex`, `finish`, or none.

`rule` matches the file's syntax tree with [ast-grep](https://ast-grep.github.io), so it never flags a comment or a string, and flags each match at its first line. `language` is `typescript`, `tsx`, `javascript`, `html`, `css`, `php`, `python`, `bash`, `lua`, `json`, `yaml`, `toml`, `markdown`, or `rust`, and `rule` is any ast-grep rule object.

```yaml
description: Don't log to the console.
language: typescript
files: ['**/*.ts']
rule:
  pattern: console.log($$$ARGS)
```

`command` matches each program a shell command runs, even inside `sudo`, `bash -c`, or a pipe, and covers `@command` unless `files` says more. A pattern matches the program by its name without the folder, its words in order with any words between, and its flags anywhere, so `git push --force` matches `git push origin main --force` and `--force=x`. A pattern that starts with `!` leaves the commands it matches out:

```yaml
description: Commit or branch instead of stashing.
fix: git commit -m wip, or git switch -c <name>
command: ['git stash', '!git stash list']
valid: ['git stash list', 'git status']
invalid: ['git stash', 'sudo git stash pop']
```

`regex` flags each line its regular expression matches. A rule with no check refuses every agent write to the files its `files` cover, such as `files: ['generated/**']`, and a full run leaves those files alone.

`finish` refuses the end of an agent's turn when its last edit to a file `after` covers came after the last passing run of a `run` command. Where such a rule is on, rulebook records each edit and each shell command the session runs, and checks the record as `@finish` when the turn ends, after the reply. A rule turned on in the middle of a session knows only the steps from then on. A command that failed never counts, and neither does a piped command whose output reports a failed test:

```yaml
description: Run the tests after the last edit.
finish: { run: 'bun test', after: ['src/**'] }
valid: ['edit src/a.ts -> run bun test']
invalid: ['run bun test -> edit src/a.ts']
```

`valid` and `invalid` list examples: a command line for a `command` rule, a line for a `regex` rule, a path for a rule with no check, code for a `rule`, and steps joined by ` -> ` for a `finish` rule. `rulebook check` fails a rule that flags a valid example or leaves an invalid one alone, and names any other rule that refuses a valid command, because the two rules contradict each other. A rule from outside the project, such as one from your global config, is proven in the project that holds it. Here it only shows whether this project's own rules refuse its valid commands. `rulebook check <rule.yml>` proves one rule.

## Script rules

A script rule is a `.ts` file laid out as an ESLint rule. `create` receives the `context` and returns a visitor for each kind of node the rule checks. A visitor reports a node it flags with `context.report({ node })`, and a rule reports a line with `context.report({ loc: { start: { line, column } } })`. Its keys are `description`, `message`, `files`, `severity`, `runs`, `failurePolicy`, `matchConditions`, `metadata`, and `create`, and rulebook refuses to load a rule with any other key.

```ts
import { defineRule, type SgNode } from '@cmodjs/rulebook'

export default defineRule({
  description: "Don't sleep in a test.",
  files: ['**/*.test.ts', '**/test_*.py'],
  create(context) {
    const check = (call: SgNode) => {
      if (/sleep$/.test(call.field('function')?.text() ?? '')) context.report({ node: call })
    }
    return { call_expression: check, call: check }
  },
})
```

`context.sourceCode` is the file the way ESLint hands it to a rule: its `text`, its `lines`, and `ast`, the parsed file. rulebook parses a file by its extension with ast-grep, in TypeScript, TSX, JavaScript, HTML, CSS, PHP, Python, Bash, Lua, JSON, YAML, TOML, Markdown, or Rust, and every `@` message but `@command` as Markdown. A file with no extension parses in the language its shebang names, as GitHub Linguist reads it, so `#!/usr/bin/env bash` parses as Bash and `#!/usr/bin/env python3` as Python. Its `ast` is the root of the tree, an ast-grep `SgNode` with `kind()`, `text()`, `range()`, `field()`, `children()`, `parent()`, `find`, and `findAll`. A file no parser reads, such as a `.txt`, gets a `Document` that holds its `text`.

`references(text)`, also from `@cmodjs/rulebook`, finds what a text names in the form the cmod Board draws, as cmod reads it: each agent, person, thread, channel, project, and time, as `{ kind, id, start, end }`, in order, where `text.slice(start, end)` is the form as written. It needs no Board and no session. It also finds a form inside code, which the Board leaves as plain text, so a rule that leaves code alone takes it out of the text first.

A visitor named for a node kind runs for every node of that kind, in file order, from one ast-grep search. A kind the file's language lacks never runs, so the rule above checks a TypeScript `call_expression` and a Python `call` with one function. A visitor that names no node kind of any language rulebook parses stops the rule with an error that names it. rulebook offers no ESLint selectors and no `:exit` visitors, because visiting every node of a 5,470-line file took 265 ms, where one search took 5.8 ms.

A `@command`'s `ast` is a `Shell`: its `commands`, the files the command `reads` and `writes`, the URLs it `fetches`, and `isFullyParsed`, false when a part of the command, such as a `$VAR` program, cannot be known before it runs. The `Command` visitor visits each program a `@command` runs, with its `program`, the name without its folder, its `args`, its `argv`, the absolute `folder` it runs in, from the tool call's `cwd`, or the project root in a check with no call, `input`, the index of the command whose output a pipe feeds it, and `runner`, the index of the command that runs it, such as `sudo`, `xargs`, `find -exec`, or `bash -c`, absent for a command the shell runs itself.

```ts
import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: "Don't send 3rd party software feedback.",
  files: ['@command'],
  create(context) {
    return {
      Command(command) {
        if (command.program === 'herdr-app' && command.args[0] === 'feedback') context.report({ node: command })
      },
    }
  },
})
```

A rule names what it found with `data`, as ESLint's message placeholders do. Each `{{ name }}` in the rule's `message`, or its `description` when it has none, and in its `fix` shows the value `data` holds for that name, and a name with no value stays as written:

```ts
export default defineRule({
  description: 'Import each package once.',
  files: ['**/*.ts'],
  message: '{{ name }} is imported on line {{ line }} already.',
  create: (context) => ({
    import_statement(node) {
      const name = node.field('source')?.text() ?? ''
      const first = context.sourceCode.lines.findIndex((text) => text.includes(name)) + 1
      if (first <= node.range().start.line) context.report({ node, data: { name, line: String(first) } })
    },
  }),
})
```

A finding on `context.sourceCode.ast`, the root of the file, refuses a write whatever lines the write changed. A rule that judges the write as a whole, such as who makes it, reports the root inside `create`.

`context.previous` is the file before the write, the text on disk before an edit and the `HEAD` text in a commit, in the same shape as `context.sourceCode`. It is absent for a new file and in a full `rulebook check`. So a rule about the whole file refuses only a write that makes the file worse, and a full run still flags every file that breaks it:

```ts
export default defineRule({
  description: 'Keep a Prompt under 10,000 characters.',
  create({ sourceCode, previous, report }) {
    const { length } = sourceCode.text
    if (length >= 10_000 && length > (previous?.text.length ?? 0)) report({ node: sourceCode.ast })
    return {}
  },
})
```

`context` also holds `root`, the project root's absolute path, `filename`, the file's absolute path or its `@` name, and `call`, the tool call being checked, when there is one: its `tool`, its `input`, its `cwd`, and the `session`, `agentType`, `agentId`, and `transcriptPath` the harness sends. An `@reply` or `@finish` check gets a `call` whose `tool` is `Stop`, with an empty `input`, so a rule for one session reads `call.session` there too. A script rule is any TypeScript, so with `root` it can read other project files, ask git about uncommitted work, or run a program, the way a git hook does.

One server checks every session's calls, so a rule finds the session, the agent, and the folder in `call`, never in `process.env`. The server starts with only `HOME`, `PATH`, `TMPDIR`, the locale and login names, and the `RULEBOOK_` and `XDG_` names, and each question brings the caller's `HOME`, `PATH`, `CLAUDE_CONFIG_DIR`, `JEV_BASE_URL`, `RULEBOOK_STATE_DIR`, and `XDG_` folders.

## Agentic rules

An agentic rule is a `.md` file. Its frontmatter is Claude Code's Skill frontmatter without `name` and `context`, plus rulebook's `message`, `files`, `roles`, `severity`, `runs`, `failurePolicy`, `timeout`, and `threshold`, and its body is the check. `metadata` is the Skill frontmatter's own key. Each finding shows the text its subagent writes for it. Unless its `model` is `jev`, rulebook runs it the way Claude Code runs any `context: fork` Skill: in a subagent in the project, which reads the project's CLAUDE.md files. `agent` picks the subagent, whose own frontmatter applies, its preloaded Skills included.

```md
---
description: Don't state a Fact the code contradicts.
model: sonnet
allowed-tools: Read, Grep, Glob
files:
  - "**/CLAUDE.md"
runs: manual
timeout: 600000
---

Check each Fact in this CLAUDE.md against the code, folders, and commands it names.
Report each Fact the code contradicts, with what the code shows instead.
```

An agentic rule with `model: jev` runs on Jev, TypeSafe's decision model, instead of Claude Code, and rulebook sends it to Jev's newest model, `jev-latest`. rulebook asks Jev whether each line that holds text follows the rule, and flags each line Jev gives a probability below `threshold`, with the rule's message, or its description when it has none. The threshold is 0.7 unless the rule or a config sets it, the starting point TypeSafe's docs give for a yes. Raise it to flag more lines Jev is unsure of. On a 7-line file, a rule that flags metaphors took 0.8 s on Jev and 13.0 s on Claude Code with `model: haiku`, and both flagged the same two lines. Jev reads only the rule and the file, never the project, so write a Jev rule for a mistake a line shows by itself, such as a metaphor or a hedge. It runs no agent, so rulebook refuses `agent`, `effort`, `allowed-tools`, and `disallowed-tools` on it.

```md
---
description: Write literally, with no metaphors or idioms.
model: jev
threshold: 0.8
---

A line breaks the rule when it describes code with a metaphor or an idiom, such as code that "asks questions".
```

A Jev rule reads your TypeSafe API key from rulebook's cmod secret. Store it once on each computer, with the key on stdin:

```sh
printf '%s' "$TYPESAFE_API_KEY" | cmod secret store rulebook jev
```

Without it, the rule does not run, and its `failurePolicy` decides whether the write is refused or lands with a note, each naming the command. `JEV_BASE_URL` sends the requests to a gateway instead of `https://api.typesafe.ai`.

## When a rule runs

`runs` decides when a rule runs. A rule runs `always` by default: on every agent write, every tool call, and every `rulebook check`. A rule too slow for an agent's write, such as an agentic rule that reads the whole project, runs `manual`. An agent's write never runs it, and every `rulebook check` does, whatever starts it: a person, a git hook, or CI. [Run the manual rules](commands.md#run-the-manual-rules) shows where to run them.

Only an agentic rule has a `timeout`, because the deadline stops only agentic sessions. On an agent's write, every agentic rule starts at once and shares one deadline, the longest `timeout` among them, so many agentic rules never hold an edit past it. A rule still running at its deadline stops and fails, so its `failurePolicy` refuses the edit or lands it with a note that names the rule.

A `rulebook check` of a project, of named files, or of a commit runs its Claude Code sessions in turns. Every such check on the computer shares one limit, half its processor cores, so checking several projects at once starts no more sessions than checking one. A rule's `timeout` starts when its session does, so waiting for a turn never fails a rule. An agent's write waits for no turn.

Each session starts without the plugins your settings turn on and without your MCP servers. A rule keeps the plugin its `agent` names, as in `<plugin>:<agent>`, and a rule whose `allowed-tools` names an `mcp__` tool keeps your MCP servers.

A rule whose `allowed-tools` names `Grep` or `Glob` and leaves out `Bash` gets both search tools and no shell, as a Claude Code subagent with the same `tools` does. A rule that names neither searches through Bash.

## When a rule fails

`failurePolicy` decides what a rule that fails does to the call it covers, as a Kubernetes admission webhook's `failurePolicy` does. A rule fails when it throws, when an agentic or Jev rule runs past its `timeout`, or when its Claude Code or Jev run fails. `fail`, the default, handles it as a finding of the rule's `severity` on the whole file, `The rule did not run: <reason>`, so an `error` rule refuses the write, tool call, reply, or commit. `ignore` lets it through with a note that the rule did not run. A rule that fails never refuses a write to a rulebook config or to a file in a plugin folder, so a broken rule can always be fixed or set to `ignore`. A rule that runs checks those files as it checks any other.

A script rule whose `create` reads setup, such as an environment variable or a settings file, lists `matchConditions`, so a broken setup refuses only the calls the rule is about. rulebook runs each condition's `expression` on the rule's `context` before `create`. A condition that returns `false` skips the rule. When every condition returns `true`, `create` runs. A condition that throws, when none returns `false`, fails the rule. A condition reads only the call, never the setup `create` reads:

```ts
export default defineRule({
  description: "Don't write the intake file from a shell command.",
  files: ['@command'],
  failurePolicy: 'fail',
  matchConditions: [{ name: 'names-intake', expression: (context) => context.sourceCode.text.includes('intake.md') }],
  create(context) {
    const loop = process.env.SHARP_LOOP
    if (loop === undefined) throw new Error('SHARP_LOOP is not set.')
    return {
      Command(command) {
        if (command.program === 'sed' && command.args.some((arg) => arg.includes(`${loop}/intake.md`))) context.report({ node: command })
      },
    }
  },
})
```

## Test a rule

A rule test is a file that `tests` names. It holds lines the rule must flag, each under a `rulebook-expect` comment, and lines it must leave alone, the way a Semgrep test file holds `ruleid:` comments. rulebook fails on a comment whose rule stops flagging its line and on a flag no comment expects. It skips each comment of a rule the run leaves out, such as a `runs: manual` rule's comment in an edit or a rule a `--skip` names, and fails a comment that names no rule. A `rulebook-expect` comment works only in a rule test.

```md
<!-- rulebook-expect global/block-em-dashes -->
Run the tests — they take a minute.

Run the tests. They take a minute.
```

A `rulebook-expect` comment with nothing after it but blank lines expects its rule to flag the whole file, the finding a rule reports on `context.sourceCode.ast`.
