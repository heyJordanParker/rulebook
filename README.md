# rulebook

rulebook checks your files against your rules: any file a rule covers, code and docs alike, every CLAUDE.md, rule, Skill, and agent file, and every agent message a rule covers. A rule is an ast-grep pattern in any of 13 languages, a TypeScript check, or a check an agent runs, and rulebook runs your project's own linters beside them. When any agent writes a file with Edit, Write, MultiEdit, or NotebookEdit, rulebook checks it as the write will leave it. An error refuses the edit, and the agent reads why, with the line it wrote. A warning lets the edit land, and the agent reads it beside the result. As the git pre-commit hook, `rulebook check --staged` checks every commit, by an agent or a person, with the project's rules and linters and the committer's global config.

rulebook checks what agents send you the same way. Before the main agent ends its turn, rulebook checks its final reply as `@reply`. An error keeps the agent from stopping once per turn, and the agent writes the whole reply again. A rewrite that still breaks a rule ends the turn, and its findings go to the Log in cmod's Settings as a warning. A subagent's answer is never checked. Before any agent runs a shell command, rulebook checks the command as `@command`, and a rule reads each program the command runs, even one inside `sudo`, `env`, `bash -c`, or `$(…)`. Before any agent calls a tool that a config's `messages` `tools` match, such as WebFetch, rulebook checks the text of every field the call sends. Before any agent posts, replies, or edits on cmod's Board, rulebook checks the text, a message in a mod's channel as `@<mod>/<path>/<thread>.md` and any other channel's message as `@board/<channel>/<thread>.md`. An error refuses the call or the Board write before it runs, and an `ask` finding makes Claude Code ask you before a call runs. A script rule also reads the call itself as `context.call`: the tool, its input, and the session and agent that make it.

```text
Edit to .claude/rules/testing.md refused. Fix every error, then edit again.

  12  error  global/block-em-dashes  Split the sentence at the em dash.
      > Run the tests — they take a minute.
```

## Install

```sh
cmod install heyJordanParker/rulebook
```

That installs the Claude Code mod and the `rulebook` program. Without cmod, `brew install heyJordanParker/rulebook/rulebook` installs the program, and `rulebook init` hooks Codex, Cursor, Gemini CLI, GitHub Copilot CLI, Windsurf, Amp, OpenCode, Antigravity, or Claude Code itself. [Installation](docs/installation.md) covers npm and building from source.

## Quick start

rulebook turns on no rule until a config does. Put `rulebook.config.ts` at the root of your project:

```ts
import { defineConfig } from '@cmodjs/rulebook'

export default defineConfig({
  plugins: { app: './rules' },
  linters: ['bun'],
})
```

`plugins` names `rules/` as the `app` rule folder, and `linters` has Bun check the types, mistakes, and format of JavaScript and TypeScript, with nothing else to install. Add your first rule as `rules/block-console-log.yml`:

```yaml
description: Don't log to the console.
language: typescript
files: ['src/**/*.ts']
rule:
  pattern: console.log($$$ARGS)
```

Run `rulebook check` in the project to check every file a rule covers. In a Claude Code session, the agent reads "Don't log to the console." before it writes a file under `src/`, and a write that adds a `console.log` is refused. To check every commit too, commit this as `.githooks/pre-commit`:

```sh
#!/bin/sh
exec rulebook check --staged
```

Then make it run, once per clone:

```sh
chmod +x .githooks/pre-commit
git config core.hooksPath .githooks
```

The `/rulebook:write-rule` Skill walks an agent through writing more rules.

### Rules for every project

Your own rules, such as rules for every CLAUDE.md you write, go in your global config at `~/.config/rulebook/rulebook.config.ts`:

```ts
import { defineConfig, recommended } from '@cmodjs/rulebook'

export default defineConfig({
  extends: [recommended],
  plugins: { global: './rules' },
})
```

`recommended` makes every harness's instruction files Prompts, such as every CLAUDE.md, AGENTS.md, and `.claude/` rule, agent, command, and Skill file, and flags a CLAUDE.md import that names no file. `plugins` names `~/.config/rulebook/rules/` as the `global` rule folder. Add your first rule there as `~/.config/rulebook/rules/block-em-dashes.ts`:

```ts
import { defineRule } from '@cmodjs/rulebook'

const EM_DASH = String.fromCharCode(0x2014)

export default defineRule({
  description: "Don't write em dashes.",
  message: 'Split the sentence at the em dash.',
  create(context) {
    context.sourceCode.lines.forEach((text, index) => {
      if (text.includes(EM_DASH)) context.report({ loc: { start: { line: index + 1, column: text.indexOf(EM_DASH) } } })
    })
    return {}
  },
})
```

A rule without `files` checks every Prompt, the files a config's `files` lists, so this rule checks every CLAUDE.md in every project. The agent reads "Don't write em dashes." beside each Prompt it opens, and a write that puts an em dash in a CLAUDE.md is refused. `/rulebook` in a session shows a full run's results in the Sidebar.

## Documentation

- [Installation](docs/installation.md): cmod, Homebrew, npm, building from source, and hooking every agent harness
- [Configuration](docs/configuration.md): the configs, `recommended`, every config key, and the project's linters
- [Rules](docs/rules.md): pattern, script, and agentic rules, their keys, and rule tests
- [Commands](docs/commands.md): every command, checking commits and CI, and approving a refused call
- [Claude Code mod](docs/claude-code.md): what the mod runs for each event, and how other mods take part in each check
- [How it works](docs/how-it-works.md): the server, the state it keeps, and what leaves your machine
- [Releasing](docs/releasing.md): publishing a version to cmod, npm, and Homebrew

## License

MIT
