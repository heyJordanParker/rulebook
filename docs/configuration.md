# Configuration

rulebook checks each file with two configs, the second merged over the first:

- `~/.config/rulebook/rulebook.config.ts`, or `$XDG_CONFIG_HOME/rulebook/rulebook.config.ts` when `XDG_CONFIG_HOME` is set, is your own global config. It applies in every project.
- The nearest `rulebook.config.ts`, in the file's folder or the nearest folder above it, up to the filesystem root, the way ESLint 10 finds its config. Only that one config applies to the file, so a nested package can hold its own, and a folder above your projects, such as `~/Developer`, holds the config of every project under it that holds none. A full run checks each file with its own nearest config.

A config pulls in other configs only through `extends`: a list of config paths, relative to the config, with `~` read as the home folder, and config objects imported from packages. A file gets the global config, then each `extends` entry from left to right, then the config's own keys. Lists add up, and a later `rules` setting merges over an earlier one key by key, as ESLint merges its rule settings, so a nearer config can turn any rule it inherits off or down. A severity written as a string, such as `'warn'`, sets only `severity`. A config reached twice merges once, at its first place. An `extends` path that names no file fails and names it.

rulebook turns on no rule by itself. `recommended`, which `@cmodjs/rulebook` exports, makes the files every agent harness reads as instructions Prompts, the way ESLint's `js.configs.recommended` turns on its rules:

```text
**/{CLAUDE,Claude}.md, **/{CLAUDE,Claude}.local.md, **/{AGENTS,AGENT,AGENTS.override,GEMINI}.md
**/.{claude,agents,amp,windsurf,gemini}/{rules,agents,commands,skills}/**/*.md
**/.cursor/rules/**/*.{md,mdc}, **/.clinerules/**/*.md, .cursorrules, .windsurfrules, .clinerules
.github/copilot-instructions.md, .github/instructions/**/*.instructions.md
```

It turns on these built-in rules:

| Rule | Severity | What it flags |
| --- | --- | --- |
| `rulebook/imports` | error | A CLAUDE.md import that names no file. |
| `rulebook/broken-links` | warn | A Markdown link to a relative path that does not exist. |
| `rulebook/stale-references` | warn | In a Prompt outside a `skills`, `agents`, or `commands` folder, which describe whatever project they run in: a path in backticks under a folder that exists, a `npm run`, `pnpm run`, `yarn run`, or `bun run` script `package.json` does not hold, or a `make` target the Makefile does not hold. A line that says "for example", "such as", or "create" is left alone, because it shows a layout. |
| `rulebook/toolchain-contradictions` | warn | A command in backticks that runs a package manager the project's one lockfile contradicts, such as `npm install` beside a `bun.lock`. |
| `rulebook/duplicate-instructions` | warn | A paragraph of 10 words or more that the same Prompt or a CLAUDE.md, AGENTS.md, or GEMINI.md in a folder above already holds. |
| `rulebook/no-self-approval` | error | A shell command of an agent that runs `rulebook approve`. |
| `rulebook/define-before-use` | error | Nothing itself. Where `bun` or `tsc` is a linter, it tells an agent to add an import, a declaration, an export, or a new file before the edit that uses it, because the type check refuses an edit that uses what is not there yet. |

Two more built-in rules stay off until a config sets their severity. `rulebook/no-suppressions` flags a comment that suppresses a linter's rule. `rulebook/unchecked-claims` flags each line of prose that says never, always, must, do not, or required, the instructions only the agent reading them enforces, so each one becomes a rule. rulebook always registers the `@reply`, `@command`, and `@finish` messages, and flags a `rulebook-expect` comment outside a rule test as `rulebook/expect-comments`.

rulebook reads no config from the Claude Code plugins that are turned on. A plugin's rules, and the tool calls and folders its `messages` name, reach a project only when a config extends the plugin's `rulebook.config.ts`.

```ts
import { defineConfig, recommended } from '@cmodjs/rulebook'

export default defineConfig({
  extends: [recommended, '../rulebook.config.ts'],
  plugins: { app: './rules' },
  files: ['docs/**/*.md'],
  tests: ['tests/**/*.md'],
  timeout: 30_000,
  existingErrors: 'warn',
  rules: {
    'global/block-em-dashes': 'off',
    'global/writing/require-plain-words': { severity: 'warn', model: 'sonnet' },
    'app/require-owners': { runs: 'manual', timeout: 300_000 },
  },
  linters: ['bun', 'ruff'],
  programs: { ruff: ['uv', 'run', 'ruff'] },
})
```

| Key | What it sets |
| --- | --- |
| `extends` | The configs this one builds on: paths relative to the config, and config objects such as `recommended`. |
| `plugins` | Each rule folder, by the name its rules carry, such as `app/require-owners`. |
| `files` | The Prompts: the files every rule without its own `files` checks, relative to the config's folder. The global config's globs, and those of a config outside the project, are relative to the project root. Every markdown file a CLAUDE.md or `.claude/rules/` file among them imports, four hops deep, counts too. Only a markdown file is a Prompt, so an imported code or text file is not. |
| `tests` | The rule tests, relative to the config. |
| `timeout` | How long an agentic rule or a linter run may take, in milliseconds, unless the rule sets its own. 30 000 by default. |
| `existingErrors` | `warn`, the default, lets an edit through an error that was already in the file. `error` blocks it too. Either way, an edit's answer lists only the findings on lines the edit wrote, and counts the rest in one line that names the `rulebook check <file>` command that lists them. An edit that adds and removes more than 1,000 lines in all counts every line as written, because finding the lines it wrote took 18 s for a rewrite of a 10,000-line file. |
| `rules` | A severity, `"off"`, or the settings of any rule: `severity`, `runs`, `failurePolicy`, `files`, and for an agentic rule `timeout`, `agent`, `model`, `effort`. `model: 'jev'` runs the rule on Jev, and `threshold` sets the probability a line needs to pass on Jev. `reason` says why a rule is weaker than at the base commit, for `rulebook check --ci`. |
| `linters` | The linters to run on every write, every commit, and every full run, such as `['bun', 'mago']`. A linter no config lists never runs. |
| `programs` | The command that runs a linter in place of the program rulebook finds, such as `{ mago: ['bun', 'scripts/mago.ts'] }`. It runs in the linter's folder, and rulebook adds its usual arguments, so a project's own wrapper can set the linter's arguments and environment, or build what the linter reads first. |
| `messages` | Where rulebook finds a message by itself. `tools` checks each matching tool call as `@<name>` before it runs, so `fetch: { tools: ['WebFetch'] }` checks each WebFetch as `@fetch`. A call is checked under the first message that matches its tool, the global config's messages first. `folder` makes a full run check each file under that folder, relative to the config, as `@<name>/<path>`. A rule covers any `@` name without it. |

## Run the project's linters

rulebook runs each linter a config's `linters` lists on every write, on the text the write will leave, before it lands. `tsc` checks a write's types against the project's other files as they are on disk. `mago analyze` runs only over the whole project, in a full run and in a commit, never on a write. A project whose configs list no linter runs none, whatever linter configs it holds. Its findings join the same answer as rulebook's own, named `<linter>/<rule>`, such as `mago/no-eval`, at the severity the linter gives them. The linter's config and baseline stay the only place its rules live.

| Linter | Files | Its config |
| --- | --- | --- |
| `bun` | JavaScript, TypeScript, CSS, and JSON | `bunfig.toml` with a `[lint]` or `[fmt]` section, an oxlint config, or an `eslint.config.*`, and `tsconfig.json` for types. [Check JavaScript and TypeScript](#check-javascript-and-typescript) says what it finds. |
| `mago` | `.php`, or the extensions `mago.toml` lists in `source.extensions` | `mago.toml`. rulebook runs `mago lint` on a write, and `mago lint` and `mago analyze` in a full run and a commit. |
| `oxlint` | JavaScript and TypeScript | `.oxlintrc.json`, `.oxlintrc.jsonc`, `oxlint.config.ts`, or `oxlint.config.mts`. Its `jsPlugins` rules run on a write and in a full run. |
| `biome` | JavaScript, TypeScript, CSS, and JSON | `biome.json` or `biome.jsonc`. rulebook checks what `biome check` checks: the linter, the formatter as `biome/format` on the first line Biome would change, and assists such as `biome/assist/source/organizeImports`. Biome's config turns each one off. |
| `stylelint` | `.css` | `stylelint.config.*` or `.stylelintrc*` |
| `ruff` | `.py` and `.pyi` | `ruff.toml`, `.ruff.toml`, or a `pyproject.toml` that holds `[tool.ruff]` |
| `selene` | `.lua` | `selene.toml` |
| `shellcheck` | `.sh`, `.bash`, `.ksh`, `.dash`, and a file with no extension whose first line is an sh, bash, dash, or ksh shebang | none: it checks every shell script |
| `sharp` | `.sharp` | `composer.json`, whose `extra.sharp` holds PHP#'s settings. rulebook runs `sharp build --stdin-input` on a write, PHP#'s check of an editor's unsaved file, which writes nothing in the project's `.sharp` folder, and `sharp build` in a full run and a commit, which compiles into it as `sharp build` always does. Each issue is `sharp/<code>`. A write gets the issues in its own file, and each error it causes in another file as a warning. Its errors about code that nothing uses yet are warnings too. A full run and a commit get every file's issues, and refuse all of these errors. |
| `pint` | `.php` | `pint.json`. rulebook runs `pint --test`, which changes no file, and names each fixer Pint would apply, such as `pint/braces_position`, on the first line Pint would change. |
| `tsc` | JavaScript and TypeScript | `tsconfig.json`. rulebook asks TypeScript 7's language server, `tsc --lsp`, on a write, and runs `tsc -b --noEmit` in a full run and a commit. |

### Check JavaScript and TypeScript

`linters: ['bun']` checks types, mistakes, and format with the checker of Bun 1.5, which comes with rulebook, so a project installs no other. It takes the place of `tsc`, `biome`, and `oxlint`, which leave rulebook in a later version. Nothing stays running: rulebook starts Bun for each write, and it ends once it has answered.

- **Types** come from `bun check`, with the nearest `tsconfig.json`. A wrong type is `bun/TS2322`, with TypeScript's own code. Bun checks the whole project on the pending text and saves what it found, so the next write checks only what changed. A write's answer holds the errors of its own file, and a full run and a commit hold every file's. While one file has a syntax error, rulebook starts Bun once more for the files that parse, so their errors still count. A file with no `tsconfig.json` above it gets no type check.
- **Mistakes** come from `bun lint`, such as `bun/react-hooks/exhaustive-deps`, with [Bun's default rules](https://bun.com/docs/lint) and what `bunfig.toml` sets. A write that closes an import loop is refused once `"import/no-cycle"` is on. A rule that needs types, such as `@typescript-eslint/no-floating-promises`, runs in a full run and a commit, never on a write.
- **Format** is `bun/format`, one finding a file, which names the first five changes. It checks JavaScript and TypeScript once `"bun/format"` is on, and CSS and JSON once `bunfig.toml` has a `[fmt]` section.

```toml title="bunfig.toml"
[fmt]
printWidth = 100
sortImports = true

[lint]
ignorePatterns = ["*.gen.ts"]

[lint.rules]
"bun/format" = "error"
"import/no-cycle" = "error"
```

rulebook finds a listed linter's config in the file's folder or the nearest folder above it in the project, and runs the linter in that folder, so the linter reads its own config, ignore files, and baseline for the real path. A listed linter runs the way its own command line runs in that folder: with its config when it finds one, and with its own defaults when it finds none. A linter that refuses to run without a config, such as Stylelint, lands the write with a note that quotes its refusal.

rulebook runs the project's own copy first, so the linter matches the version the project's CI runs: `vendor/bin/mago`, `vendor/bin/sharp`, `vendor/bin/pint`, `node_modules/oxlint`, `node_modules/stylelint`, and `node_modules/typescript` under Bun, Biome's native program in `node_modules/@biomejs/cli-<os>-<arch>`, and `.venv/bin/ruff`. rulebook brings its own oxlint 1.86.0, Biome 2.6.4, and Stylelint 17.15.0, built into the program, and runs them when the project has none. For Mago, `sharp`, Pint, `tsc`, ruff, selene, and shellcheck, rulebook runs the program on `PATH` next, and `bun` is always the one in rulebook, or the Bun 1.5 that runs `@cmodjs/rulebook`. When neither copy exists the write lands with a note that names the missing program.

Pint reads only files on disk, so on a write rulebook copies the pending text to the file's path inside a temporary folder outside the project and runs `pint --test` there with the project's `pint.json`. Its `exclude`, `notName`, and `notPath` apply to that path as they do in the project, and nothing lands in the project folder. A file Pint cannot parse is a `pint/error` finding on the line Pint names.

Biome also reads only files on disk with the findings `biome check` gives, so on a write rulebook copies the pending text to a temporary folder outside the project, with the Biome configs, plugins, ignore files, and `package.json` files that apply to it, and starts `biome check` there. No Biome keeps running. When the file's imports lead back to it, rulebook copies the files they reach too and starts Biome again, so `noImportCycles` refuses the write that closes a loop. The other rules of Biome's project domain, such as `noUnresolvedImports`, need every file of the project, so they run in a full `rulebook check`, `--staged`, and `--ci`, and never on a write.

`tsc` runs `tsc -b --noEmit` from the outermost folder that holds a `tsconfig.json`, so a root `tsconfig.json` that lists every project in its `references` checks them all, as `tsc -b` does there. It writes no JavaScript, and keeps its `.tsbuildinfo` files as `tsc -b` does. Each error is `tsc/TS<code>` on its file and line. A `tsc` that reports an error outside every JavaScript and TypeScript file, such as a broken `tsconfig.json`, or that finds no `tsconfig.json`, lands the run with a note that quotes it. On a write, `tsc` reports only errors, as `tsc -b` does, never its suggestions, such as an unused variable.

The server keeps one language server running for each project folder that `tsc` and oxlint check, and asks it about each write, so a write waits only for the check and never for the linter to start. The first write after the server starts a worker waits for the start, about 1 s for `tsc` on a large project. A language server stops with its worker, and an edit to its linter's config replaces the worker, so the next write reads the new config. `tsc`'s language server reads the project's other files from disk itself, up to about 200 ms after they change.

An error on a line that was already in the file is a warning, as with rulebook's own rules. Every finding a linter reports reaches the agent: an error refuses the write, and everything else, such as shellcheck's info and style, is a warning. A Mago issue is an error at or above the `minimum-fail-level` that `mago.toml` sets for `[linter]` or `[analyzer]`, `error` by default, so rulebook refuses what `mago` itself fails on. Each linter run may take the config's `timeout`.

`linters` in a config lists the linters to run:

```ts
linters: ['mago', 'oxlint']
```

The lists of the global config, every config a config extends, and the config itself add up, so a linter the global config lists runs in every project. A file runs only the linters its own configs list.

An agent whose write a linter refuses can silence the rule with a comment instead of fixing the code. `rulebook/no-suppressions` bans those comments, the way `eslint-comments/no-use` bans ESLint's. It is off until a config turns it on:

```ts
rules: { 'rulebook/no-suppressions': 'error' }
```

It flags each line that holds a suppression comment of a linter rulebook runs, whether or not a config lists that linter:

| Linter | Suppression comments |
| --- | --- |
| `bun` | The comments of `oxlint` and `tsc`, and `prettier-ignore` |
| `oxlint` | `oxlint-disable`, `oxlint-disable-line`, `oxlint-disable-next-line`, and the same `eslint-disable` forms |
| `biome` | `biome-ignore`, `biome-ignore-all`, and `biome-ignore-start` |
| `mago` | `@mago-expect` and `@mago-ignore` |
| `sharp` | `@mago-expect` and `@mago-ignore` |
| `ruff` | `noqa`, `ruff: noqa`, `flake8: noqa`, `ruff: ignore[`, `ruff: disable[`, and `ruff: file-ignore[` |
| `shellcheck` | `shellcheck disable=` |
| `stylelint` | `stylelint-disable`, `stylelint-disable-line`, and `stylelint-disable-next-line` |
| `selene` | `-- selene: allow(` and `--# selene: allow(` |
| `pint` | `@php-cs-fixer-ignore`, which Pint reads at the start or end of a file |
| `tsc` | `@ts-expect-error`, `@ts-ignore`, and `@ts-nocheck` |

It checks every file with an extension a linter covers, and every file with no extension, so a Markdown file that names a suppression comment is never flagged. Its `files` setting changes that. A suppression that was already in the file is an existing finding, as with every rule.
