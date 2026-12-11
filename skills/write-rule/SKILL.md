---
name: write-rule
description: Write or change a rulebook rule, a check rulebook runs on any file, agent reply, shell command, or tool call it covers, on every agent write and every commit. TRIGGER when asked to add, change, or test a rulebook rule, or to edit a rulebook.config.ts. DO NOT TRIGGER to fix a Prompt that a rulebook rule flagged; fix the Prompt.
---

# Write a rulebook rule

## 1. Find the config that holds the rule

- `~/.config/rulebook/rulebook.config.ts` applies to every project, and the nearest `rulebook.config.ts` at or above a file's folder merges over it.
- `extends` merges config paths, `~` as home, and objects such as `recommended`, left to right, before the config's own keys.
- `plugins` names each rule folder. A rule is a file at any depth, named `<plugin>/<path without extension>`: `rules/writing/block-em-dashes.ts` under `global` is `global/writing/block-em-dashes`.
- `rules` sets a rule to `'off'`, a severity, or an object that also overrides `files`, `runs`, an agentic rule's `timeout`, `agent`, `model`, `effort`, and `threshold`, and gives the `reason` a rule is weaker for `rulebook check --ci`.
- No rule is on by default. `extends: [recommended]` turns on `rulebook/imports`, `broken-links`, `stale-references`, `toolchain-contradictions`, and `duplicate-instructions`. `no-suppressions` and `unchecked-claims` wait for a severity. A plugin's rules apply only when a config extends its `rulebook.config.ts`.
- `files` lists the Prompts a rule without `files` checks, and `tests` the rule tests, relative to the config's folder.
- `messages` registers a message: `tools` checks each matching tool call as `@<name>`, and `folder` makes a full run check its files as `@<name>/<path>`. `@reply`, `@command`, and `@finish` are built in.
- `linters` lists the linters to run: `mago`, `pint`, `oxlint`, `biome`, `stylelint`, `tsc`, `ruff`, `selene`, `shellcheck`.

IF you move or rename a rule:
### Rename it in every config setting and `rulebook-expect` comment
A setting or comment that names the old path fails with an error.

## 2. Name the rule for what it does

Start it with `block` when the thing is refused everywhere, `limit` when one place allows it, or `require` when every match takes one shape.

### Give every rule a `description`, and a `message` only when it differs
`description` is the Rule in one plain line, and rulebook refuses a rule without one. `message` is the text each finding shows, and `fix` one line under it with the command or change that clears it. A rule that needs two messages is two rules.
Example: `description: Don't write em dashes.` with `message: Split the sentence at the em dash.`

## 3. Pick the fastest kind of rule that can catch the mistake

The extension picks the kind. A pattern or script rule takes a millisecond, a Jev rule under a second, and a Claude Code rule seconds to minutes:

- `.yml` is a pattern rule, which matches a syntax tree, a command, a line, or a turn's last edits
- `.ts` is a script rule, which runs your TypeScript on the text and syntax tree
- `.md` is an agentic rule, which runs a Claude Code subagent, or Jev with `model: jev`

IF the project's own linter can express the check:
### Add it to that linter's config instead
rulebook reports its findings as `<linter>/<rule>` once a config's `linters` lists it.

### Cover what the rule checks with `files`
A rule without `files` checks every Prompt. Globs are relative to the config that names the rule's plugin. `@reply` is the main Agent's final reply, `@command` each shell command an Agent runs, and any other `@` name a mod's message, such as `@inbox/**`, or a Board message, `@board/<channel>/**`. Only a glob that starts with `@` matches a message.
Example: `files: ['**', '@reply', '@inbox/**']`

## 4. Write a pattern rule when the code's shape decides

It flags each match at its first line, never inside a comment or a string. `language` is `typescript`, `tsx`, `javascript`, `html`, `css`, `php`, `python`, `bash`, `lua`, `json`, `yaml`, `toml`, `markdown`, or `rust`, and `rule` is any ast-grep rule object.

```yaml
description: Don't log to the console.
language: typescript
files: ['**/*.ts']
rule:
  pattern: console.log($$$ARGS)
```

IF the language is PHP:
### Give the pattern a `<?php` context and a selector
A bare pattern such as `var_dump($$$ARGS)` parses as text and matches nothing.
Example: `pattern: { context: '<?php var_dump($$$ARGS);', selector: function_call_expression }`

A `.yml` rule holds `rule`, or one of these checks:

- `command: ['git stash', '!git stash list']` matches each program a command runs, its words in order and its flags anywhere, and leaves each `!` pattern out
- `regex: '\bTODO\b'` flags each line it matches
- `finish: { run: 'bun test', after: ['src/**'] }` refuses a turn's end when an edit `after` covers came after the last passing `run`
- no check refuses every agent write to the rule's `files`

### List `valid` and `invalid` examples
`rulebook check` fails a rule that flags a `valid` example, misses an `invalid` one, or that another rule contradicts. A `finish` example is steps joined by ` -> `, such as `run bun test -> edit src/a.ts`.

## 5. Write a script rule when a program decides

A script rule is an ESLint rule. `create(context)` returns a visitor per node kind, and reports with `context.report({ node })` or `context.report({ loc: { start: { line, column } } })`.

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

- `context.sourceCode` holds `text`, `lines`, and `ast`, the root ast-grep `SgNode`. Every `@` message but `@command` parses as Markdown.
- A visitor named for a node kind runs on each node of that kind, never in a language that lacks it: a call is `call_expression` in TypeScript and Rust, `call` in Python, and `function_call_expression` in PHP. A name that is no node kind stops the rule.
- `context` also holds `root`, `filename`, `previous`, and `call`: `tool`, `input`, `cwd`, `session`, `agentType`, `agentId`, and `transcriptPath`.

IF the rule checks shell commands:
### Cover `@command` and visit `Command`
Use a `command` pattern rule when words decide. `ast` is a `Shell` with `commands`, `reads`, `writes`, and `fetches`. `Command` visits every program, even inside `sudo`, `bash -c`, or a pipe, with `program`, `args`, `argv`, `folder`, `input`, and `runner`, the index of the command running it.
Example: `Command(command) { if (command.program === 'herdr-app' && command.args[0] === 'feedback') context.report({ node: command }) }`

IF the rule judges the whole write, such as who makes it or the file's length:
### Report the root inside `create`
A finding on `context.sourceCode.ast` refuses the write whatever lines it changed. A rule about who writes reads `context.call`, because a NotebookEdit reaches `create` with no text. A rule about the file compares with `context.previous`, absent for a new file and in a full run.
Example:
```ts
create({ sourceCode, previous, report }) {
  const { length } = sourceCode.text
  if (length >= 10_000 && length > (previous?.text.length ?? 0)) report({ node: sourceCode.ast })
  return {}
},
```

IF several rules share code:
### Put the shared module beside the plugin folder and import it by relative path
Every `.ts` file in a plugin folder loads as a rule, and a rule imports only `@cmodjs/rulebook` by package name.

## 6. Write an agentic rule when it takes judgment

Its body is the check. It runs as a forked Skill in a subagent in the project, `general-purpose` unless `agent` names one. Its frontmatter adds `timeout`, `threshold`, `agent`, `model`, `effort`, `allowed-tools`, and `disallowed-tools`.

```md
---
description: Name code with code words, never Domain.md words.
model: haiku
effort: low
files: ["**/Claude.md"]
---

Report each sentence that names a file, method, or class with a Domain.md word.
```

IF one line shows the mistake by itself, such as a metaphor or a hedge:
### Run the rule on Jev with `model: jev`
Jev judges each line in under a second and flags each line below `threshold`, 0.7 by default. It reads only the rule and the file, takes no `agent`, `effort`, or tool keys, and needs `cmod secret store rulebook jev`.

## 7. Set when it runs

- `severity` is `error`, the default, which refuses the write, tool call, or commit, `warn`, which lands with a note, `ask`, which asks the person first and refuses where nobody can answer, or `shadow`, which only `rulebook log` shows. Start a risky rule as `shadow`. An error on a line the write did not write is a warning, unless the config sets `existingErrors: 'error'`.
- `metadata` is a map rulebook passes to other mods, such as `{ mode: 'propose' }`.
- `runs` is `always`, the default, or `manual`, which runs only in `rulebook check`: commits, full runs, `/rulebook`, and CI.
- `timeout` is an agentic rule's milliseconds, 30 000 by default. A file's agentic rules share the longest one.

IF an agentic rule takes longer than an edit can wait:
### Make it manual with a `timeout` past one run on its largest file

## 8. Write a test for the rule

A rule test is a file the config's `tests` names, in the rule's language. Put each line the rule must flag under a `rulebook-expect` comment, and add lines it must leave alone. A comment with only blank lines after it expects a flag on the whole file.

```md
<!-- rulebook-expect global/block-hedging -->
The tests probably pass.

The tests pass.
```

## 9. Run the rule

Find the rule in `rulebook inspect rules` with no failure beside it. Run `rulebook check <rule test or .yml rule>`, which passes with no output above the count line, and `rulebook check --command='<line>'`, which exits 1 when a rule flags the line.
