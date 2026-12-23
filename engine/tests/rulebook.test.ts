import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { watch } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

setDefaultTimeout(60_000)

const MAIN = join(import.meta.dir, '..', 'src', 'main.ts')
const ASK = join(import.meta.dir, 'ask.ts')

const EM_DASH_RULE = `import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: "Don't write em dashes.",
  message: 'Split the sentence at the em dash.',
  create(context) {
    context.sourceCode.lines.forEach((text, index) => {
      if (text.includes('\\u2014')) context.report({ loc: { start: { line: index + 1, column: text.indexOf('\\u2014') } } })
    })
    return {}
  },
})
`

const HEDGING_RULE = `import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: 'State a claim only once you checked it.',
  message: 'Check the claim, then state it.',
  severity: 'warn',
  create(context) {
    context.sourceCode.lines.forEach((text, index) => {
      if (/\\bprobably\\b/.test(text)) context.report({ loc: { start: { line: index + 1, column: 0 } } })
    })
    return {}
  },
})
`

function lineRule(description: string, match: string, extra = ''): string {
  return `export default { description: ${JSON.stringify(description)}, ${extra}create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes(${JSON.stringify(match)})) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n`
}

let home: string
let project: string
let calls: string

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'rulebook-home-')))
  project = join(home, 'project')
  calls = join(home, 'claude-calls')
  mkdirSync(project)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: project })
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `import { defineConfig, recommended } from '@cmodjs/rulebook'
export default defineConfig({ extends: [recommended], plugins: { global: './rules' }, files: ['**/CLAUDE.md'], tests: ['tests/*.md'] })
`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-em-dashes.ts'), EM_DASH_RULE)
  write(join(home, 'config', 'rulebook', 'rules', 'block-hedging.ts'), HEDGING_RULE)
})

afterEach(() => rmSync(home, { recursive: true, force: true }))

function write(file: string, text: string): string {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  return file
}

function fakeClaude(answer: string, delaySeconds = 0): string {
  const program = write(join(home, 'bin', 'claude'), `#!/bin/sh
printf '%s\\n' "$*" >> '${calls}'
while [ $# -gt 0 ]; do
  if [ "$1" = "--plugin-dir" ]; then cat "$2/skills/check/SKILL.md" >> '${calls}'; fi
  shift
done
cat > /dev/null
sleep ${delaySeconds}
cat <<'JSON'
${answer}
JSON
`)
  chmodSync(program, 0o755)
  return program
}

function agenticRule(name: string, frontmatter: string): void {
  write(join(home, 'config', 'rulebook', 'rules', `${name}.md`), `---\ndescription: Name code with code words, never Domain.md words.\n${frontmatter}\n---\n\nReport each Domain.md word that names code.\n`)
}

function linkedRule(): { dotfiles: string; rule: string } {
  const dotfiles = join(home, 'dotfiles')
  const rule = write(join(project, 'rules', 'style.md'), '<!-- a maintainer note — keep it short -->\n@gone.md\n')
  mkdirSync(join(dotfiles, 'rules'), { recursive: true })
  symlinkSync(join(project, 'rules'), join(dotfiles, 'rules', 'inbox'))
  mkdirSync(join(home, '.claude'))
  symlinkSync(join(dotfiles, 'rules'), join(home, '.claude', 'rules'))
  return { dotfiles, rule }
}

function rulebook(args: readonly string[], stdin?: string, claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[]}}'), cwd = project, env: Readonly<Record<string, string>> = {}, entry = MAIN) {
  const run = Bun.spawnSync([process.execPath, entry, ...args], {
    cwd,
    stdin: stdin === undefined ? 'ignore' : new Blob([stdin]),
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, 'config'), RULEBOOK_STATE_DIR: join(home, 'state'), PATH: `${dirname(claude)}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: undefined, ...env },
  })
  return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() }
}

function edit(tool: string, input: Record<string, unknown>, claude?: string) {
  const run = rulebook(['call'], JSON.stringify({ tool_name: tool, tool_input: input, cwd: project }), claude, project, {}, ASK)
  expect(run.stderr).toBe('')
  return JSON.parse(run.stdout) as { refuse?: string; note?: string; failures: string[]; findings: unknown[] }
}

const NOTHING = { failures: [], findings: [] }

test('an error refuses the edit and names the rule and the line', () => {
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '# Facts\n\nRun it — it restows.\n' })
  expect(answer.refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  3  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it — it restows.')
})

test('a warning lets the edit land and tells the agent', () => {
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'It probably works.\n' })
  expect(answer).toEqual({
    note: 'Edit to CLAUDE.md allowed with warnings:\n\n  1  warning  global/block-hedging  Check the claim, then state it.\n     > It probably works.',
    failures: [],
    findings: [{ rule: 'global/block-hedging', line: 1, level: 'warning', message: 'Check the claim, then state it.', quote: 'It probably works.', isExisting: false }],
  })
})

test('a file outside every config files is not checked', () => {
  expect(edit('Write', { file_path: join(project, 'notes.md'), content: 'Run it — now.\n' })).toEqual(NOTHING)
})

test('an error already in the file is a warning, unless existingErrors makes it an error, and the answer counts it in one line', () => {
  const file = write(join(project, 'CLAUDE.md'), 'Old line — here.\nSecond line.\n')
  const answer = edit('Edit', { file_path: file, old_string: 'Second line.', new_string: 'Second line, now edited.' })
  expect(answer.refuse).toBeUndefined()
  expect(answer.note).toBe('Edit to CLAUDE.md allowed with warnings:\n\n1 warning in this file was there before this edit. `rulebook check CLAUDE.md` lists it.')

  write(join(project, 'rulebook.config.ts'), `export default { existingErrors: 'error' }\n`)
  expect(edit('Edit', { file_path: file, old_string: 'Second line.', new_string: 'Second line, now edited.' }).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n1 error in this file was there before this edit. `rulebook check CLAUDE.md` lists it.')
})

test('an edit that adds one em dash to a file holding 5 old ones refuses with the one new line quoted and the count line', () => {
  const file = write(join(project, 'CLAUDE.md'), [1, 2, 3, 4, 5].map((step) => `Step ${step} \u2014 old.`).join('\n') + '\nRun it now.\n')
  const answer = edit('Edit', { file_path: file, old_string: 'Run it now.', new_string: 'Run it \u2014 now.' })
  expect(answer.refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  6  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n5 more warnings in this file were there before this edit. `rulebook check CLAUDE.md` lists them.')
  expect(answer.findings).toHaveLength(6)
})

test('a MultiEdit is checked as the file reads after every replacement', () => {
  const file = write(join(project, 'CLAUDE.md'), 'One.\nTwo.\n')
  const answer = edit('MultiEdit', { file_path: file, edits: [{ old_string: 'One.', new_string: 'One — more.' }, { old_string: 'Two.', new_string: 'Two.' }] })
  expect(answer.refuse).toContain('1  error  global/block-em-dashes')
})

test("a project config turns a global rule off or changes its level, and adds the project's own rules", () => {
  write(join(project, 'rulebook.config.ts'), `import { defineConfig } from '@cmodjs/rulebook'
export default defineConfig({ plugins: { app: './rules' }, rules: { 'global/block-em-dashes': 'warn', 'global/block-hedging': 'off' } })
`)
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rules','block-npm-run.ts'), lineRule('Run just, never npm run.', 'npm run', "message: 'Run just.', "))
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} probably.\nRun npm run migrate.\n` })
  expect(answer.refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  2  error  app/block-npm-run  Run just.\n     > Run npm run migrate.\n\nWarnings:\n  1  warning  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} probably.`)
})

test("a file in packages/a/ with its own rulebook.config.ts uses that config plus the global config, and not the root's, unless it extends the root's", () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': 'off' } }\n`)
  write(join(project, 'packages', 'a', 'rulebook.config.ts'), `export default { files: ['**/*.md'] }\n`)
  const nested = join(project, 'packages', 'a', 'docs', 'x.md')
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` })).toEqual(NOTHING)
  expect(edit('Write', { file_path: nested, content: `Run it ${dash} now.\n` }).refuse).toBe(`Edit to packages/a/docs/x.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
  write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  write(nested, `Run it ${dash} now.\n`)
  write(join(project, 'notes', 'y.md'), `Run it ${dash} now.\n`)
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`packages/a/docs/x.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 error, 0 warnings in 2 files\n`)

  write(join(project, 'packages', 'a', 'rulebook.config.ts'), `export default { extends: ['../../rulebook.config.ts'], files: ['**/*.md'] }\n`)
  expect(edit('Write', { file_path: nested, content: `Run it ${dash} now.\n` })).toEqual(NOTHING)
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe('0 errors, 0 warnings in 2 files\n')
})

test("a project with no config of its own, under a folder that holds one, uses that folder's config plus the global config, until the project holds its own", () => {
  const dash = String.fromCharCode(0x2014)
  write(join(home, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': 'warn' } }\n`)
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} probably.\n` })
  expect(answer.refuse).toBeUndefined()
  expect(answer.findings).toEqual([
    { rule: 'global/block-em-dashes', line: 1, level: 'warning', message: 'Split the sentence at the em dash.', quote: `Run it ${dash} probably.`, isExisting: false },
    { rule: 'global/block-hedging', line: 1, level: 'warning', message: 'Check the claim, then state it.', quote: `Run it ${dash} probably.`, isExisting: false },
  ])
  write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`CLAUDE.md\n  1  warning  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n0 errors, 1 warning in 1 file\n`)

  write(join(project, 'rulebook.config.ts'), 'export default {}\n')
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} again.\n` }).refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} again.`)
})

test("extends: ['../rulebook.config.ts'] merges the global config, then each extends entry, then the config's own keys, so a later rules setting turns an inherited rule to 'warn'", () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, rules: { 'global/block-em-dashes': 'off', 'global/block-hedging': 'error' } }\n`)
  write(join(project, 'rules','block-npm-run.ts'), lineRule('Run just, never npm run.', 'npm run', "message: 'Run just.', "))
  write(join(project, 'a', 'rulebook.config.ts'), `export default { extends: ['../rulebook.config.ts'], rules: { 'global/block-em-dashes': 'warn' } }\n`)
  const answer = edit('Write', { file_path: join(project, 'a', 'CLAUDE.md'), content: `Run it ${dash} probably.\nRun npm run migrate.\n` })
  expect(answer.findings).toEqual([
    { rule: 'global/block-em-dashes', line: 1, level: 'warning', message: 'Split the sentence at the em dash.', quote: `Run it ${dash} probably.`, isExisting: false },
    { rule: 'global/block-hedging', line: 1, level: 'error', message: 'Check the claim, then state it.', quote: `Run it ${dash} probably.`, isExisting: false },
    { rule: 'app/block-npm-run', line: 2, level: 'error', message: 'Run just.', quote: 'Run npm run migrate.', isExisting: false },
  ])
})

test('a missing extends path fails and names it', () => {
  write(join(project, 'rulebook.config.ts'), `export default { extends: ['./shared/rulebook.config.ts'] }\n`)
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe(`rulebook: ${join(project, 'rulebook.config.ts')}: extends "./shared/rulebook.config.ts", but ${join(project, 'shared', 'rulebook.config.ts')} is not a file.\n`)
})

test('a broken CLAUDE.md import is not flagged with no config, and is flagged once a config extends recommended, which needs no files of its own', () => {
  rmSync(join(home, 'config'), { recursive: true })
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '@gone.md\n' })).toEqual(NOTHING)
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `import { defineConfig, recommended } from '@cmodjs/rulebook'\nexport default defineConfig({ extends: [recommended], plugins: { global: './rules' } })\n`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), lineRule("Don't run x.", 'Run x.'))
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '@gone.md\n' }).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  rulebook/imports  The import names gone.md, which is not a file. Fix the path or remove the import.\n     > @gone.md')
  expect(edit('Write', { file_path: join(project, '.claude', 'skills', 'deploy', 'SKILL.md'), content: 'Run x.\n' }).refuse).toBe("Edit to .claude/skills/deploy/SKILL.md refused. Fix every error, then edit again.\n\n  1  error  global/block-x  Don't run x.\n     > Run x.")
  expect(edit('Write', { file_path: join(project, 'docs', 'notes.md'), content: 'Run x.\n' })).toEqual(NOTHING)
})

const NO_SUPPRESSIONS = `export default { rules: { 'rulebook/no-suppressions': 'error' } }\n`

test('a write that adds an oxlint-disable-next-line comment lands with no config, and is refused once a config turns rulebook/no-suppressions on', () => {
  const content = '// oxlint-disable-next-line no-debugger\ndebugger\n'
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content })).toEqual(NOTHING)
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content }).refuse).toBe('Edit to src/app.ts refused. Fix every error, then edit again.\n\n  1  error  rulebook/no-suppressions  This comment suppresses oxlint. Fix the code oxlint flags, and remove the comment.\n     > // oxlint-disable-next-line no-debugger')
})

test('an edit elsewhere in a file that already held a suppression comment lands with the existing-findings count line, and rulebook lists the suppression', () => {
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  const file = write(join(project, 'src', 'app.ts'), '// oxlint-disable-next-line no-debugger\ndebugger\nconst a = 1\n')
  const answer = edit('Edit', { file_path: file, old_string: 'const a = 1', new_string: 'const a = 2' })
  expect(answer.refuse).toBeUndefined()
  expect(answer.note).toBe('Edit to src/app.ts allowed with warnings:\n\n1 warning in this file was there before this edit. `rulebook check src/app.ts` lists it.')
  expect(rulebook(['check', 'src/app.ts']).stdout).toBe('src/app.ts\n  1  error  rulebook/no-suppressions  This comment suppresses oxlint. Fix the code oxlint flags, and remove the comment.\n     > // oxlint-disable-next-line no-debugger\n\n1 error, 0 warnings in 1 file\n')
})

test.each([
  ['oxlint', 'app.ts', '// oxlint-disable-next-line no-debugger'],
  ['oxlint', 'app.ts', 'debugger // oxlint-disable-line no-debugger'],
  ['oxlint', 'app.ts', '/* oxlint-disable no-debugger */'],
  ['oxlint', 'app.js', '// eslint-disable-next-line no-debugger'],
  ['oxlint', 'app.js', 'debugger // eslint-disable-line no-debugger'],
  ['oxlint', 'app.js', '/* eslint-disable */'],
  ['biome', 'app.ts', '// biome-ignore lint/suspicious/noDebugger: reason'],
  ['biome', 'app.ts', '// biome-ignore-all lint/suspicious/noDebugger: reason'],
  ['biome', 'app.ts', '// biome-ignore-start lint/suspicious/noDebugger: reason'],
  ['biome', 'style.css', '/* biome-ignore lint/complexity/noImportantStyles: reason */'],
  ['mago', 'app.php', '// @mago-expect lint:no-shorthand-ternary'],
  ['mago', 'app.php', '// @mago-ignore all'],
  ['mago', 'app.php', ' * @mago-ignore analysis:missing-return-statement'],
  ['ruff', 'app.py', 'import os  # noqa: F401'],
  ['ruff', 'app.py', 'import os  # type: ignore # NOQA'],
  ['ruff', 'app.py', '# ruff: noqa'],
  ['ruff', 'app.py', '# flake8: noqa'],
  ['ruff', 'app.py', 'import os  # ruff: ignore[F401]'],
  ['ruff', 'app.py', '# ruff: disable[E501]'],
  ['ruff', 'app.py', '# ruff: file-ignore[F401]'],
  ['shellcheck', 'run.sh', '# shellcheck disable=SC2086'],
  ['shellcheck', 'run.sh', '# shellcheck source=/dev/null disable=SC1091'],
  ['shellcheck', 'deploy', '# shellcheck disable=SC2086'],
  ['stylelint', 'style.css', '/* stylelint-disable */'],
  ['stylelint', 'style.css', 'a { color: pink !important; } /* stylelint-disable-line declaration-no-important */'],
  ['stylelint', 'style.css', '/* stylelint-disable-next-line declaration-no-important */'],
  ['selene', 'init.lua', '-- selene: allow(unused_variable)'],
  ['selene', 'init.lua', '--# selene: allow(unused_variable)'],
])('rulebook/no-suppressions flags a %s suppression in %s: %s', (linter, name, comment) => {
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  expect(edit('Write', { file_path: join(project, 'src', name), content: `${comment}\n` }).findings).toEqual([
    { rule: 'rulebook/no-suppressions', line: 1, level: 'error', message: `This comment suppresses ${linter}. Fix the code ${linter} flags, and remove the comment.`, quote: comment, isExisting: false },
  ])
})

test('rulebook/no-suppressions flags neither a comment that ends a suppression nor a Prompt that names one', () => {
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: '/* oxlint-enable no-debugger */\n// biome-ignore-end lint/suspicious/noDebugger: reason\n' })).toEqual(NOTHING)
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Never write `// oxlint-disable-next-line`.\n' })).toEqual(NOTHING)
})

test('a config that names a rule no plugin holds fails loudly', () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/no-such-rule': 'off' } }\n`)
  const run = rulebook(['check', '--stdin-file-path=CLAUDE.md'], 'x\n')
  expect(run.code).toBe(2)
  expect(run.stderr).toContain('sets the rule "global/no-such-rule", which no plugin holds')
})

test('an agentic rule runs as a forked Skill with its own frontmatter, and its findings refuse the edit', () => {
  agenticRule('block-domain-words-for-code', 'agent: explorer\nmodel: haiku\neffort: low\nallowed-tools: Read\nfiles:\n  - "**/CLAUDE.md"\nseverity: error')
  const claude = fakeClaude('{"type":"result","is_error":false,"result":"{\\"findings\\": [{\\"line\\": 1, \\"message\\": \\"Slice names a commit here.\\"}]}"}')
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Each Slice is a commit.\n' }, claude)
  expect(answer.refuse).toContain('1  error  global/block-domain-words-for-code  Slice names a commit here.')
  const recorded = readFileSync(calls, 'utf8')
  for (const part of ['-p', '--output-format stream-json', '--plugin-dir', '{"disableAllHooks":true,"enabledPlugins":{}}', '"context":"fork"', '"agent":"explorer"', '"model":"haiku"', '"effort":"low"', '"allowed-tools":["Read"]', '"disallowed-tools":["Edit","Write","MultiEdit","NotebookEdit"]', '1 | Each Slice is a commit.']) expect(recorded).toContain(part)
})

test("an agentic rule's findings count when its subagent answers through the StructuredOutput tool", () => {
  agenticRule('require-true-facts', 'model: sonnet')
  const stream = [
    '{"type":"assistant","parent_tool_use_id":"forked-command-rulebook-rule:check","message":{"content":[{"type":"tool_use","name":"StructuredOutput","input":{"findings":[{"line":1,"message":"The code says otherwise."}]}}]}}',
    '{"type":"result","subtype":"success","is_error":false,"result":"Command completed"}',
  ].join('\n')
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, fakeClaude(stream)).refuse).toContain('1  error  global/require-true-facts  The code says otherwise.')
})

test('an agentic session gets its Skill as the prompt argument, so it starts even when Claude Code stops waiting for stdin', () => {
  agenticRule('require-true-facts', 'model: haiku')
  const claude = write(join(home, 'bin', 'claude'), `#!/bin/sh
if [ "$1" != "/rulebook-rule:check" ]; then echo 'Error: Input must be provided either through stdin or as a prompt argument when using --print' >&2; exit 1; fi
echo '{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"The code says otherwise."}]}}'
`)
  chmodSync(claude, 0o755)
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, claude)
  expect(answer.failures).toEqual([])
  expect(answer.refuse).toContain('1  error  global/require-true-facts  The code says otherwise.')
})

test('a manual rule never runs on an edit, and runs when rulebook runs', () => {
  agenticRule('require-true-facts', 'runs: manual')
  const claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"The code says otherwise."}]}}')
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, claude)).toEqual(NOTHING)
  write(join(project, 'CLAUDE.md'), 'A fact.\n')
  const run = rulebook(['check'], undefined, claude)
  expect(run.code).toBe(1)
  expect(run.stdout).toBe('CLAUDE.md\n  1  error  global/require-true-facts  The code says otherwise.\n     > A fact.\n\n1 error, 0 warnings in 1 file\n')
})

test('a Jev rule that names an agent fails to load, and a config that sets model jev and an agent on one rule fails', () => {
  agenticRule('require-true-facts', 'model: jev\nagent: explorer')
  const { failures } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { failures: string[] }
  expect(failures).toEqual([`${join(home, 'config', 'rulebook', 'rules', 'require-true-facts.md')}: model jev runs the rule on Jev, which runs no agent, so rulebook does not read agent. The rule global/require-true-facts checks nothing until it loads.`])
  agenticRule('require-true-facts', 'agent: explorer')
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/require-true-facts': { model: 'jev', effort: 'low' } } }\n`)
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe('rulebook: A rulebook config sets effort on global/require-true-facts, which runs on Jev, and Jev runs no agent.\n')
})

test('a threshold on a Claude rule or outside 0 to 1 fails to load, and a config that sets one on a Claude rule fails', () => {
  const source = join(home, 'config', 'rulebook', 'rules', 'require-true-facts.md')
  const failures = () => (JSON.parse(rulebook(['inspect', 'rules']).stdout) as { failures: string[] }).failures
  agenticRule('require-true-facts', 'model: sonnet\nthreshold: 0.9')
  expect(failures()).toEqual([`${source}: threshold is the probability Jev must give a line to pass, so it needs model: jev. The rule global/require-true-facts checks nothing until it loads.`])
  agenticRule('require-true-facts', 'model: jev\nthreshold: 90')
  expect(failures()).toEqual([`${source}: threshold is a probability above 0 and at most 1. The rule global/require-true-facts checks nothing until it loads.`])
  agenticRule('require-true-facts', 'model: sonnet')
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/require-true-facts': { threshold: 0.9 } } }\n`)
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe("rulebook: A rulebook config sets threshold on global/require-true-facts, which runs on Claude Code. threshold is the probability Jev must give a line to pass, so it needs model: 'jev'.\n")
})

test('two agentic rules with timeouts of 300 and 600 ms end within one 600 ms deadline, and the edit lands', () => {
  write(join(project, 'rulebook.config.ts'), `export default { timeout: 300, rules: { 'global/require-true-facts': { timeout: 600 } } }\n`)
  agenticRule('block-domain-words-for-code', 'model: haiku\nfailurePolicy: ignore')
  agenticRule('require-true-facts', 'timeout: 450\nfailurePolicy: ignore')
  const started = performance.now()
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Each Slice is a commit.\n' }, fakeClaude('{}', 5))
  expect(performance.now() - started).toBeLessThan(3_000)
  expect(answer.refuse).toBeUndefined()
  expect(answer.failures).toEqual([
    'global/block-domain-words-for-code did not run on CLAUDE.md: it ran past 600 ms',
    'global/require-true-facts did not run on CLAUDE.md: it ran past 600 ms',
  ])
})

test('a config that sets timeout on a static rule fails and names the rule', () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { timeout: 600 } } }\n`)
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe('rulebook: A rulebook config sets timeout on global/block-em-dashes, a static rule, which runs no agent.\n')
})

function loggingClaude(sessionMs: number, together = 1): { readonly claude: string; readonly log: string } {
  const log = join(home, 'claude-log')
  const claude = write(join(home, 'bin', 'claude'), `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs'
appendFileSync('${log}', 'start\\n')
while (readFileSync('${log}', 'utf8').split('start').length <= ${together}) await Bun.sleep(20)
await Bun.sleep(${sessionMs})
appendFileSync('${log}', 'end\\n')
console.log('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"Checked."}]}}')
`)
  chmodSync(claude, 0o755)
  return { claude, log }
}

function projectOfTwelve(name: string): string {
  const folder = join(home, name)
  mkdirSync(folder)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: folder })
  for (let number = 1; number <= 12; number += 1) write(join(folder, `part-${number}`, 'CLAUDE.md'), 'A fact.\n')
  return folder
}

function startCheck(cwd: string, claude: string) {
  return Bun.spawn([process.execPath, MAIN, 'check'], {
    cwd,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, 'config'), RULEBOOK_STATE_DIR: join(home, 'state'), PATH: `${dirname(claude)}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: undefined },
  })
}

const SLOTS = Math.max(1, availableParallelism() >> 1)

test('two projects checked at once run no more agentic sessions together than half the cores, and every file gets its answer', async () => {
  agenticRule('require-true-facts', 'runs: manual')
  const { claude, log } = loggingClaude(400, SLOTS)
  const runs = [projectOfTwelve('one'), projectOfTwelve('two')].map((folder) => startCheck(folder, claude))
  const outputs = await Promise.all(runs.map((run) => new Response(run.stdout).text()))
  for (const output of outputs) expect(output).toEndWith('12 errors, 0 warnings in 12 files\n')
  let running = 0
  let most = 0
  for (const line of readFileSync(log, 'utf8').trim().split('\n')) {
    running += line === 'start' ? 1 : -1
    most = Math.max(most, running)
  }
  expect(most).toBe(SLOTS)
})

test('a check killed while its sessions run frees their slots, and another check still answers for every file', async () => {
  agenticRule('require-true-facts', 'runs: manual')
  const { claude, log } = loggingClaude(400)
  const changes = watch(home)
  const killed = startCheck(projectOfTwelve('one'), claude)
  for await (const { filename } of changes) if (filename === basename(log)) break
  const other = startCheck(projectOfTwelve('two'), claude)
  killed.kill('SIGKILL')
  expect(await new Response(other.stdout).text()).toEndWith('12 errors, 0 warnings in 12 files\n')
})

test("a rule's timeout starts once its session has a slot, so waiting for one never fails a check", async () => {
  agenticRule('require-true-facts', 'runs: manual\ntimeout: 5000')
  const files = 4 * SLOTS
  for (let number = 1; number <= files; number += 1) write(join(project, `part-${number}`, 'CLAUDE.md'), 'A fact.\n')
  const started = performance.now()
  const run = rulebook(['check'], undefined, loggingClaude(1_800).claude)
  expect(performance.now() - started).toBeGreaterThan(5_000)
  expect(run.stdout).toEndWith(`${files} errors, 0 warnings in ${files} files\n`)
  expect(run.stdout).not.toContain('did not run')
})

test('an agentic session starts with every enabled plugin and MCP server off, except those its rule names', () => {
  write(join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'inbox@market': true, 'reviewer@market': true } }))
  write(join(project, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'docs@market': true } }))
  write(join(project, '.claude', 'settings.local.json'), JSON.stringify({ enabledPlugins: { 'local@market': true } }))
  const started = (frontmatter: string): string => {
    rmSync(calls, { force: true })
    agenticRule('require-true-facts', frontmatter)
    edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[]}}'))
    return readFileSync(calls, 'utf8').split('\n')[0] ?? ''
  }
  const bare = started('model: haiku')
  expect(bare).toContain('"enabledPlugins":{"inbox@market":false,"reviewer@market":false,"docs@market":false,"local@market":false}')
  expect(bare).toContain('--strict-mcp-config')
  expect(started('agent: reviewer:facts')).toContain('"enabledPlugins":{"inbox@market":false,"docs@market":false,"local@market":false}')
  const mcp = started('allowed-tools: mcp__plugin_docs_search__find')
  expect(mcp).toContain('"enabledPlugins":{"inbox@market":false,"reviewer@market":false,"local@market":false}')
  expect(mcp).not.toContain('--strict-mcp-config')
})

test('an agentic session whose rule names Grep or Glob and no Bash gets those tools and no shell', () => {
  const started = (allowed: string): string => {
    rmSync(calls, { force: true })
    agenticRule('require-true-facts', `allowed-tools: ${allowed}`)
    edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[]}}'))
    return readFileSync(calls, 'utf8').split('\n')[0] ?? ''
  }
  const search = started('Read, Grep, Glob')
  expect(search).toContain('--allowedTools Grep Glob')
  expect(search).toContain('NotebookEdit Bash')
  for (const allowed of ['Read', 'Read, Grep, Bash(git log *)']) {
    const other = started(allowed)
    expect(other).not.toContain('--allowedTools')
    expect(other).not.toContain('NotebookEdit Bash')
  }
})

test('a pattern rule flags each match of its ast-grep rule at its first line, and never a comment or a string', () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['src/**/*.ts'] }\n`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-console-log.yml'), "description: Don't log to the console.\nlanguage: typescript\nfiles: ['**/*.ts']\nrule:\n  pattern: console.log($$$ARGS)\n")
  write(join(project, 'src', 'app.ts'), "// console.log('in a comment')\nconst text = \"console.log('in a string')\"\nconsole.log(\n  text,\n)\n")
  expect(rulebook(['check', '--skip=agentic', 'src/app.ts']).stdout).toBe("src/app.ts\n  3  error  global/block-console-log  Don't log to the console.\n     > console.log(\n\n1 error, 0 warnings in 1 file\n")
})

test('a pattern rule in PHP flags a PHP file', () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['**/*.php'] }\n`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-var-dump.yml'), "description: Don't leave var_dump in the code.\nlanguage: php\nrule:\n  pattern:\n    context: '<?php var_dump($$$ARGS);'\n    selector: function_call_expression\n")
  write(join(project, 'debug.php'), '<?php\n$user = load();\nvar_dump($user);\n')
  expect(rulebook(['check', '--skip=agentic', 'debug.php']).stdout).toBe("debug.php\n  3  error  global/block-var-dump  Don't leave var_dump in the code.\n     > var_dump($user);\n\n1 error, 0 warnings in 1 file\n")
})

test('a rule in a subfolder carries the folder in its name, and a config or rulebook-expect comment that names it without the folder fails and names it', () => {
  write(join(home, 'config', 'rulebook', 'rules', 'writing', 'block-x.ts'), lineRule("Don't write x.", 'x', "message: 'Remove the x.', "))
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Run x.\n' }).refuse).toContain('1  error  global/writing/block-x  Remove the x.')

  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'block-x.md'), '<!-- rulebook-expect global/block-x -->\nRun x.\n')
  expect(rulebook(['check', ruleTest]).stdout).toContain('1  error  global/block-x  This rulebook-expect comment expects global/block-x to flag line 2, and it does not.')

  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-x': 'off' } }\n`)
  const run = rulebook(['check', '--stdin-file-path=CLAUDE.md'], 'Run x.\n')
  expect(run.code).toBe(2)
  expect(run.stderr).toContain('A rulebook config sets the rule "global/block-x", which no plugin holds. The rules are rulebook/imports, rulebook/no-suppressions, rulebook/no-self-approval, rulebook/broken-links, rulebook/stale-references, rulebook/toolchain-contradictions, rulebook/duplicate-instructions, rulebook/unchecked-claims, global/block-em-dashes, global/block-hedging, global/writing/block-x.')
})

test('a rule of any kind without a description checks nothing, every other rule still checks, and the rules listing and a full run name it once', () => {
  const dash = String.fromCharCode(0x2014)
  const rules = join(home, 'config', 'rulebook', 'rules')
  const undescribed = {
    'block-x.ts': `export default { create: () => ({}) }\n`,
    'block-y.md': '---\nmodel: haiku\n---\n\nReport each y.\n',
    'block-z.yml': 'language: typescript\nrule:\n  pattern: z\n',
  }
  write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  for (const [name, text] of Object.entries(undescribed)) {
    const rule = write(join(rules, name), text)
    const failure = `${rule}: a rule needs a description: the Rule in one line of plain words, such as "Don't write em dashes." The rule global/${name.slice(0, name.lastIndexOf('.'))} checks nothing until it loads.`
    expect(rulebook(['check', '--skip=agentic'])).toEqual({ code: 1, stdout: `CLAUDE.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n${failure}\n\n1 error, 0 warnings in 1 file\n`, stderr: '' })
    expect((JSON.parse(rulebook(['inspect', 'rules']).stdout) as { failures: string[] }).failures).toEqual([failure])
    expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} again.\n` })).toEqual({
      refuse: `Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} again.`,
      failures: [],
      findings: [{ rule: 'global/block-em-dashes', line: 1, level: 'error', message: 'Split the sentence at the em dash.', quote: `Run it ${dash} again.`, isExisting: false }],
    })
    rmSync(rule)
  }
})

test("a project's rule that fails to load leaves the global rules checking that project, and a config setting for it is no error", () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, rules: { 'app/require-readme-sections': 'warn' } }\n`)
  const rule = write(join(project, 'rules','require-readme-sections.ts'), `export default { create: () => ({}) }\n`)
  const listing = rulebook(['inspect', 'rules'])
  expect(listing.stderr).toBe('')
  expect((JSON.parse(listing.stdout) as { failures: string[] }).failures).toEqual([`${rule}: a rule needs a description: the Rule in one line of plain words, such as "Don't write em dashes." The rule app/require-readme-sections checks nothing until it loads.`])
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` }).refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
})

test('rulebook inspect rules lists, for the project folder, each rule that is on with its id, description, severity, metadata, whether it covers every file or a message, and a regular expression for each path it covers, each registered message with a regular expression for each tool that sends it, and the files and folders the rules come from', () => {
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, messages: { inbox: { tools: ['mcp__inbox__*'] } }, rules: { 'global/block-hedging': 'off', 'global/block-em-dashes': 'warn' } }\n`)
  write(join(project, 'rules', 'block-npm-run.md'), '---\ndescription: Run just, never npm run.\nfiles: ["**", "@reply"]\nseverity: ask\nmetadata:\n  mode: build\n---\n\nReport each npm run.\n')
  const run = rulebook(['inspect', 'rules'])
  const listed = { source: expect.any(String), flags: '' }
  expect(run.stderr).toBe('')
  expect(JSON.parse(run.stdout)).toEqual({
    root: project,
    sources: [join(home, 'config', 'rulebook', 'rulebook.config.ts'), join(project, 'rulebook.config.ts'), join(home, 'config', 'rulebook', 'rules'), join(project, 'rules')],
    folders: [{
      path: '',
      rules: [
        { id: 'rulebook/imports', description: 'Import only files that exist.', severity: 'error', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/no-self-approval', description: 'After a refusal, finish the task in a way every rule allows, even one that changes what was asked, and say what changed. Only when the rule refuses something it was never meant to catch, leave that part undone instead of rewording it. Report the rule to its owner with the refused call, and finish that part once it is fixed. Only a person approves the refused call.', severity: 'error', metadata: {}, isEverywhere: true, files: [listed] },
        { id: 'rulebook/broken-links', description: 'Link only files that exist.', severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/stale-references', description: 'Name only files, scripts, and make targets that exist.', severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/toolchain-contradictions', description: "Name the package manager this project's lockfile names.", severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/duplicate-instructions', description: 'Write each instruction in one Prompt.', severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'global/block-em-dashes', description: "Don't write em dashes.", severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'app/block-npm-run', description: 'Run just, never npm run.', severity: 'ask', metadata: { mode: 'build' }, isEverywhere: true, files: [listed, listed] },
      ],
    }],
    messages: [
      { name: '@reply', tools: [] },
      { name: '@finish', tools: [] },
      { name: '@command', tools: [listed, listed, listed] },
      { name: '@inbox', tools: [listed] },
    ],
    failures: [],
  })
})

test('rulebook inspect rules lets the mod tell that a rule from packages/a/rulebook.config.ts applies to packages/a/x.md and not to packages/b/x.md', () => {
  write(join(project, 'packages', 'a', 'rulebook.config.ts'), `export default { plugins: { a: './rules' } }\n`)
  write(join(project, 'packages', 'a', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", files: ['**/*.md'], create: () => ({}) }\n`)
  write(join(project, 'packages', 'b', 'rulebook.config.ts'), 'export default {}\n')
  const { folders } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { path: string; rules: { id: string; files: { source: string; flags: string }[] }[] }[] }
  const rulesFor = (path: string) => {
    const folder = folders.filter((each) => each.path === '' || path.startsWith(`${each.path}/`)).sort((a, b) => b.path.length - a.path.length)[0]
    return (folder?.rules ?? []).filter((rule) => rule.files.some(({ source, flags }) => new RegExp(source, flags).test(path))).map(({ id }) => id)
  }
  expect(folders.map(({ path }) => path)).toEqual(['', 'packages/a', 'packages/b'])
  expect(rulesFor('packages/a/x.md')).toEqual(['a/block-x'])
  expect(rulesFor('packages/b/x.md')).toEqual([])
  expect(rulesFor('notes/x.md')).toEqual([])
})

test('each regular expression rulebook inspect rules lists covers the paths and @-names its glob covers', () => {
  const paths = ['CLAUDE.md', 'packages/claude/CLAUDE.md', '.claude/rules/style.md', '.env', 'src', 'src/app.ts', 'src/lib/deep/util.ts', '@reply', '@inbox', '@inbox/proposal/x.md']
  const covered: [string, string[]][] = [
    ['**', ['CLAUDE.md', 'packages/claude/CLAUDE.md', '.claude/rules/style.md', '.env', 'src', 'src/app.ts', 'src/lib/deep/util.ts']],
    ['**/*.md', ['CLAUDE.md', 'packages/claude/CLAUDE.md', '.claude/rules/style.md']],
    ['**/CLAUDE.md', ['CLAUDE.md', 'packages/claude/CLAUDE.md']],
    ['*.md', ['CLAUDE.md']],
    ['.claude/rules/*.md', ['.claude/rules/style.md']],
    ['.*', ['.env']],
    ['src/**', ['src/app.ts', 'src/lib/deep/util.ts']],
    ['src/*.ts', ['src/app.ts']],
    ['{src,packages}/**/*.{ts,md}', ['packages/claude/CLAUDE.md', 'src/app.ts', 'src/lib/deep/util.ts']],
    ['@reply', ['@reply']],
    ['@inbox', ['@inbox']],
    ['@inbox/**', ['@inbox/proposal/x.md']],
    ['@*', ['@reply', '@inbox']],
  ]
  const globs = covered.map(([glob]) => glob)
  write(join(project, 'rulebook.config.ts'), `export default { messages: { inbox: { folder: '../inbox-items' } }, rules: { 'global/block-em-dashes': { files: ${JSON.stringify(globs)} } } }\n`)
  const { folders } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; files: { source: string; flags: string }[] }[] }[] }
  const listed = folders[0]?.rules.find(({ id }) => id === 'global/block-em-dashes')?.files ?? []
  expect(listed.map(({ source, flags }, index) => [globs[index], paths.filter((path) => new RegExp(source, flags).test(path))])).toEqual(covered)
})

test('a rule test passes while each rulebook-expect comment fires, and fails on one that stops firing or a flag no comment expects', () => {
  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'block-em-dashes.md'), '<!-- rulebook-expect global/block-em-dashes -->\nRun it \u2014 now.\n\nRun it now.\n')
  expect(rulebook(['check', ruleTest]).code).toBe(0)
  write(ruleTest, '<!-- rulebook-expect global/block-em-dashes -->\nRun it now.\n\nRun it \u2014 now.\n')
  const run = rulebook(['check', ruleTest])
  expect(run.code).toBe(1)
  expect(run.stdout).toContain('1  error  global/block-em-dashes  This rulebook-expect comment expects global/block-em-dashes to flag line 2, and it does not.')
  expect(run.stdout).toContain('4  error  global/block-em-dashes  Split the sentence at the em dash. (no rulebook-expect comment expects this flag)')
})

test("a rule test skips each rulebook-expect comment of a rule outside the run's scope, and still fails one that names no rule", () => {
  agenticRule('require-true-facts', 'runs: manual')
  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'require-true-facts.md'), '<!-- rulebook-expect global/require-true-facts -->\nThe sky is green.\n')
  expect(rulebook(['check', '--skip=agentic', ruleTest])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  expect(edit('Write', { file_path: ruleTest, content: '<!-- rulebook-expect global/require-true-facts -->\nThe grass is blue.\n' })).toEqual(NOTHING)
  write(ruleTest, '<!-- rulebook-expect global/no-such-rule -->\nThe sky is green.\n')
  expect(rulebook(['check', '--skip=agentic', ruleTest]).stdout).toContain('1  error  global/no-such-rule  This rulebook-expect comment expects global/no-such-rule to flag line 2, and it does not.')
})

test('a rulebook-expect comment outside a rule test is an error, and one shown in a code block is text', () => {
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '<!-- rulebook-expect global/block-em-dashes -->\nRun it now.\n' })
  expect(answer.refuse).toContain('1  error  rulebook/expect-comments  A rulebook-expect comment works only in a rule test. Remove it.')
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '```md\n<!-- rulebook-expect global/block-em-dashes -->\n```\n' })).toEqual(NOTHING)
})

test("a CLAUDE.md's imports are linted as Prompts, and an import that points at no file is an error that quotes its line", () => {
  write(join(project, 'CLAUDE.md'), '@extra.md\n@include included.md\n`@literal.md`\n@gone.md\n')
  for (const name of ['extra.md', 'included.md', 'literal.md']) write(join(project, name), 'Run it — now.\n')
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.code).toBe(1)
  expect(run.stdout).toBe([
    'CLAUDE.md',
    '  2  error  rulebook/imports  The import names include, which is not a file. Fix the path or remove the import.',
    '     > @include included.md',
    '  4  error  rulebook/imports  The import names gone.md, which is not a file. Fix the path or remove the import.',
    '     > @gone.md',
    '',
    'extra.md',
    '  1  error  global/block-em-dashes  Split the sentence at the em dash.',
    '     > Run it — now.',
    '',
    '3 errors, 0 warnings in 2 files',
    '',
  ].join('\n'))
})

test('frontmatter and the comments Claude Code removes are never checked, and a comment Claude sees is', () => {
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '---\ntitle: Rules — for agents\n---\n# Rules\n\n<!-- a maintainer note — keep it short -->\n\n- Keep it short. <!-- a note — in a list item -->\n' })
  expect(answer.refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  8  error  global/block-em-dashes  Split the sentence at the em dash.\n     > - Keep it short. <!-- a note — in a list item -->')
})

test('an edit to a file a CLAUDE.md imports is checked as a Prompt', () => {
  write(join(project, 'CLAUDE.md'), '@docs/style.md\n')
  const file = write(join(project, 'docs', 'style.md'), 'Keep it short.\n')
  const answer = edit('Edit', { file_path: file, old_string: 'Keep it short.', new_string: 'Keep it short — always.' })
  expect(answer.refuse).toBe('Edit to docs/style.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Keep it short — always.')
})

test('a code or text file a CLAUDE.md imports is never a Prompt, because only markdown is', () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'CLAUDE.md'), '@docs/style.txt\n@src/schema.ts\n')
  const file = write(join(project, 'docs', 'style.txt'), `Keep it short ${dash} always.\n`)
  write(join(project, 'src', 'schema.ts'), `export const note = 'short ${dash} always'\n`)
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.stdout).not.toContain('style.txt')
  expect(run.stdout).not.toContain('schema.ts')
  expect(edit('Edit', { file_path: file, old_string: 'always', new_string: 'every time' }).refuse).toBeUndefined()
})

test('an edit to a file a CLAUDE.md imports two hops deep is read as Claude Code reads it and checked', () => {
  write(join(project, 'CLAUDE.md'), '@docs/guide.md\n')
  write(join(project, 'docs', 'guide.md'), '@style.md\n')
  const file = write(join(project, 'docs', 'style.md'), '<!-- a maintainer note -->\nKeep it short.\n')
  const answer = edit('Edit', { file_path: file, old_string: '<!-- a maintainer note -->\nKeep it short.', new_string: '<!-- a maintainer note — hidden -->\nKeep it short — always.' })
  expect(answer.refuse).toBe('Edit to docs/style.md refused. Fix every error, then edit again.\n\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Keep it short — always.')
})

test('imports load four hops deep, the way Claude Code loads them', () => {
  write(join(project, 'CLAUDE.md'), '@docs/1.md\n')
  for (const hop of [1, 2, 3, 4, 5]) write(join(project, 'docs', `${hop}.md`), `@${hop + 1}.md\nRun it — now.\n`)
  const flagged = [1, 2, 3, 4].map((hop) => `docs/${hop}.md\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it — now.\n\n`).join('')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`${flagged}4 errors, 0 warnings in 5 files\n`)
})

test('a project CLAUDE.md imports from outside the project only when ~/.claude.json approves it', () => {
  write(join(project, 'CLAUDE.md'), '@../outside.md\n')
  const outside = write(join(home, 'outside.md'), 'Run it — now.\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe('0 errors, 0 warnings in 1 file\n')
  write(join(home, '.claude.json'), JSON.stringify({ projects: { [project]: { hasClaudeMdExternalIncludesApproved: true } } }))
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a CLAUDE.md under ~/.claude imports from anywhere', () => {
  write(join(home, '.claude', 'CLAUDE.md'), '@../outside.md\n')
  const outside = write(join(home, 'outside.md'), 'Run it — now.\n')
  expect(rulebook(['check', '--skip=agentic'], undefined, undefined, join(home, '.claude')).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a .claude/rules file reads as Claude Code reads it: its frontmatter and comments are never checked, and its imports are', () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['.claude/rules/style.md'] }\n`)
  write(join(project, '.claude', 'rules', 'style.md'), '---\npaths:\n  - "src/**"\ndescription: Style — for src\n---\n<!-- a maintainer note — keep it short -->\n@extra.md\n@gone.md\n')
  write(join(project, '.claude', 'rules', 'extra.md'), 'Run it — now.\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe([
    '.claude/rules/extra.md',
    '  1  error  global/block-em-dashes  Split the sentence at the em dash.',
    '     > Run it — now.',
    '',
    '.claude/rules/style.md',
    '  8  error  rulebook/imports  The import names .claude/rules/gone.md, which is not a file. Fix the path or remove the import.',
    '     > @gone.md',
    '',
    '2 errors, 0 warnings in 2 files',
    '',
  ].join('\n'))
})

test('a rules file that ~/.claude/rules links to reads as a user rules file, which imports from anywhere', () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['**/rules/*.md'] }\n`)
  const rule = write(join(project, 'packages', 'claude', 'rules', 'style.md'), '<!-- a maintainer note — keep it short -->\n@../../../../outside.md\n')
  mkdirSync(join(home, '.claude'))
  symlinkSync(join(project, 'packages', 'claude', 'rules'), join(home, '.claude', 'rules'))
  const outside = write(join(home, 'outside.md'), 'Run it — now.\n')
  expect(edit('Write', { file_path: rule, content: '<!-- a note — edited -->\n@../../../../outside.md\n' })).toEqual(NOTHING)
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a write through ~/.claude/rules, a link into the project, is checked as a write to the file the link reaches, for an existing file, a new one, and one in a new folder', () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { files: ['rules/**/*.md'] }\n`)
  write(join(project, 'rules', 'scope.md'), 'Keep it short.\n')
  mkdirSync(join(home, '.claude'))
  symlinkSync(join(project, 'rules'), join(home, '.claude', 'rules'))
  for (const name of ['scope.md', 'new.md']) {
    expect(edit('Write', { file_path: join(home, '.claude', 'rules', name), content: 'Keep it short.\n@gone.md\n' }).refuse).toBe(`Edit to rules/${name} refused. Fix every error, then edit again.\n\n  2  error  rulebook/imports  The import names rules/gone.md, which is not a file. Fix the path or remove the import.\n     > @gone.md`)
  }
  expect(edit('Write', { file_path: join(home, '.claude', 'rules', 'new-folder', 'x.md'), content: `Run it ${dash} now.\n` }).refuse).toBe(`Edit to rules/new-folder/x.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
})

test('a rules file in a folder that a symlinked subfolder of ~/.claude/rules reaches reads as a user rules file in its own repository', () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['rules/*.md'] }\n`)
  linkedRule()
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe('rules/style.md\n  2  error  rulebook/imports  The import names rules/gone.md, which is not a file. Fix the path or remove the import.\n     > @gone.md\n\n1 error, 0 warnings in 1 file\n')
})

test('the repository that holds the symlinked subfolder lints each rules file behind it once, even through a link back to itself', () => {
  const { dotfiles, rule } = linkedRule()
  symlinkSync(join(project, 'rules'), join(project, 'rules', 'again'))
  Bun.spawnSync(['git', 'init', '-q'], { cwd: dotfiles })
  write(join(dotfiles, 'rulebook.config.ts'), `export default { files: ['rules/**/*.md'] }\n`)
  expect(rulebook(['check', '--skip=agentic'], undefined, undefined, dotfiles).stdout).toBe(`${rule}\n  2  error  rulebook/imports  The import names ${join(project, 'rules', 'gone.md')}, which is not a file. Fix the path or remove the import.\n     > @gone.md\n\n1 error, 0 warnings in 1 file\n`)
})

test("a project .claude/rules folder's symlinked subfolder that leaves the project is linted only when ~/.claude.json approves it", () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['.claude/rules/**/*.md'] }\n`)
  const shared = write(join(home, 'shared', 'style.md'), '<!-- a maintainer note — keep it short -->\nRun it — now.\n')
  mkdirSync(join(project, '.claude', 'rules'), { recursive: true })
  symlinkSync(join(home, 'shared'), join(project, '.claude', 'rules', 'shared'))
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe('0 errors, 0 warnings in 0 files\n')
  write(join(home, '.claude.json'), JSON.stringify({ projects: { [project]: { hasClaudeMdExternalIncludesApproved: true } } }))
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`${shared}\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 1 file\n`)
})

test("an edit refusal quotes the flagged line, and a finding without a message shows the rule's description", () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), lineRule("Don't write x.", 'x'))
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Keep it short.\nRun x.\n' })
  expect(answer.refuse).toBe("Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  2  error  global/block-x  Don't write x.\n     > Run x.")
})

test('rulebook check --stdin-file-path=@reply checks a reply with each rule whose files cover @reply, and its refusal quotes the line', () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['**', '@reply'] }, 'global/block-hedging': { files: ['**'] } } }\n`)
  const refusal = 'Reply refused. Fix every error, then write the whole reply again.\n\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it — now.\n'
  expect(rulebook(['check', '--stdin-file-path=@reply'], 'It probably works.\nRun it — now.')).toEqual({ code: 1, stdout: refusal, stderr: '' })
  expect(JSON.parse(rulebook(['check', '--stdin-file-path=@reply', '--reporter=json'], 'It probably works.\nRun it — now.').stdout)).toEqual({
    reports: [{ path: '@reply', failures: [], findings: [{ rule: 'global/block-em-dashes', line: 2, level: 'error', message: 'Split the sentence at the em dash.', quote: 'Run it — now.', isExisting: false }] }],
    failures: [],
  })
})

test('rulebook check --stdin-file-path checks any @-name with the rules whose files cover it, with no config naming the message, and a file as the text it will hold', () => {
  const dash = String.fromCharCode(0x2014)
  expect(rulebook(['check', '--stdin-file-path=@inbox/proposal/x.md'], `Run it ${dash} now.`)).toEqual({ code: 0, stdout: '', stderr: '' })

  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['@inbox/**'] }, 'global/block-hedging': { files: ['**'] } } }\n`)
  expect(rulebook(['check', '--stdin-file-path=@inbox/proposal/x.md'], `Run it ${dash} probably.`)).toEqual({ code: 1, stdout: `Inbox refused. Fix every error, then send it again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} probably.\n`, stderr: '' })
  expect(rulebook(['check', '--stdin-file-path=notes.md'], 'It probably works.\n')).toEqual({ code: 0, stdout: 'Edit to notes.md allowed with warnings:\n\n  1  warning  global/block-hedging  Check the claim, then state it.\n     > It probably works.\n', stderr: '' })
})

test('rulebook check --skip skips a rule, every rule of a plugin, and every agentic rule', () => {
  const dash = String.fromCharCode(0x2014)
  agenticRule('block-domain-words', 'model: haiku')
  write(join(project, 'CLAUDE.md'), `It probably works ${dash} now.\n`)
  const claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"Slice names a commit here."}]}}')
  const rules = (args: readonly string[]) => (JSON.parse(rulebook(['check', '--reporter=json', ...args], undefined, claude).stdout) as { reports: { findings: { rule: string }[] }[] }).reports.flatMap(({ findings }) => findings.map(({ rule }) => rule))
  expect(rules([])).toEqual(['global/block-domain-words', 'global/block-em-dashes', 'global/block-hedging'])
  expect(rules(['--skip=agentic'])).toEqual(['global/block-em-dashes', 'global/block-hedging'])
  expect(rules(['--skip=global/block-hedging', '--skip=agentic'])).toEqual(['global/block-em-dashes'])
  expect(rules(['--skip=global'])).toEqual([])
})

test('rulebook names its commands and refuses one it does not have', () => {
  expect(rulebook([]).stdout).toContain('rulebook check --staged')
  expect(rulebook(['lint'])).toEqual({ code: 2, stdout: '', stderr: 'rulebook: lint is not a rulebook command. `rulebook --help` lists them.\n' })
  expect(rulebook(['check', '--staged', 'CLAUDE.md'])).toEqual({ code: 2, stdout: '', stderr: 'rulebook: rulebook check takes files, --staged, --stdin-file-path, or --ci, one at a time.\n' })
})

test("a turned-on plugin's rulebook.config.ts registers no message until a config extends it", () => {
  write(join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'inbox@market': true } }))
  write(join(home, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'inbox@market': [{ scope: 'user', installPath: join(home, 'cache', 'inbox@market') }] } }))
  write(join(home, 'cache', 'inbox@market', 'rulebook.config.ts'), `export default { messages: { inbox: { tools: ['mcp__inbox__*'] } } }\n`)
  const messages = () => (JSON.parse(rulebook(['inspect', 'rules']).stdout) as { messages: { name: string }[] }).messages.map(({ name }) => name)
  expect(messages()).toEqual(['@reply', '@finish', '@command'])

  write(join(project, 'rulebook.config.ts'), `export default { extends: ['~/cache/inbox@market/rulebook.config.ts'] }\n`)
  expect(messages()).toEqual(['@reply', '@finish', '@command', '@inbox'])
})

test("CLAUDE_CONFIG_DIR moves Claude Code's config folder: a file in its rules/ reads as a user rules file", () => {
  const dash = String.fromCharCode(0x2014)
  const claude = join(home, 'moved-claude')
  write(join(claude, 'rulebook.config.ts'), `export default { files: ['rules/*.md'], rules: { 'global/block-em-dashes': { files: ['**'] } } }\n`)
  write(join(claude, 'rules', 'style.md'), `<!-- a maintainer note ${dash} keep it short -->\n@../../outside.md\n`)
  const outside = write(join(home, 'outside.md'), `Run it ${dash} now.\n`)

  expect(rulebook(['check', '--skip=agentic'], undefined, undefined, claude).stdout).toBe(`rules/style.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > <!-- a maintainer note ${dash} keep it short -->\n\n1 error, 0 warnings in 1 file\n`)
  expect(rulebook(['check', '--skip=agentic'], undefined, undefined, claude, { CLAUDE_CONFIG_DIR: claude }).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 error, 0 warnings in 2 files\n`)
})

test("a legacy .config.json in Claude Code's config folder replaces ~/.claude.json while it holds anything, as Claude Code reads it", () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'CLAUDE.md'), '@../outside.md\n')
  const outside = write(join(home, 'outside.md'), `Run it ${dash} now.\n`)
  write(join(home, '.claude.json'), JSON.stringify({ projects: { [project]: { hasClaudeMdExternalIncludesApproved: true } } }))
  write(join(home, '.claude', '.config.json'), JSON.stringify({ projects: {} }))
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe('0 errors, 0 warnings in 1 file\n')
  write(join(home, '.claude', '.config.json'), '')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a full run lists each flagged file in a registered message folder by its @-name', () => {
  const items = join(home, 'inbox-items')
  write(join(project, 'rulebook.config.ts'), `export default { messages: { inbox: { folder: '${items}' } }, rules: { 'global/block-em-dashes': { files: ['@inbox/**'] } } }\n`)
  write(join(items, 'proposal', 'a.md'), 'Run it — now.\n')
  write(join(items, 'report', 'b.md'), 'Run it now.\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe('@inbox/proposal/a.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n')
})

test("a rule whose files cover any file checks an edit to it, and a full run lists it, but never a binary file", () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['**'] } } }\n`)
  const file = write(join(project, 'src', 'app.ts'), "const note = 'Run it now.'\n")
  expect(edit('Edit', { file_path: file, old_string: 'Run it now.', new_string: 'Run it — now.' }).refuse).toBe("Edit to src/app.ts refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > const note = 'Run it — now.'")
  write(file, "const note = 'Run it — now.'\n")
  writeFileSync(join(project, 'image.bin'), Buffer.from([0, 0xe2, 0x80, 0x94, 0]))
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe("src/app.ts\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > const note = 'Run it \u2014 now.'\n\n1 error, 0 warnings in 2 files\n")
})

test('a rule that reads text flags the line it reads in a CLAUDE.md whose frontmatter and comments Claude Code removes', () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", create: (context) => { context.sourceCode.text.split('\\n').forEach((line, index) => { if (line.includes('x')) context.report({ loc: { start: { line: index + 1, column: line.indexOf('x') } } }) }); return {} } }\n`)
  const answer = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '---\ntitle: Rules\n---\n<!-- a maintainer note -->\n\nRun x.\n' })
  expect(answer.refuse).toBe("Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  6  error  global/block-x  Don't write x.\n     > Run x.")
})

test('an edit that writes a line whose text the file already holds elsewhere reports that line as written', () => {
  const dash = String.fromCharCode(0x2014)
  agenticRule('require-true-facts', 'model: haiku')
  const file = write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\nSecond line.\n`)
  const answer = edit('Edit', { file_path: file, old_string: 'Second line.', new_string: `Second line.\nRun it ${dash} now.` })
  expect(answer.refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  3  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 more warning in this file was there before this edit. \`rulebook check CLAUDE.md\` lists it.`)
  expect(readFileSync(calls, 'utf8')).toContain('The edit wrote lines 3.')
})

test('a Write that rewrites every line of a 10,000-line file answers within 5 s, where a full line diff takes 18 s, and counts every line it holds as written', () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['**'] } } }\n`)
  const lines = (word: string) => [`Run it ${dash} now.`, ...Array.from({ length: 10_000 }, (_, index) => `${word} line ${index}.`)].join('\n')
  const file = write(join(project, 'notes.txt'), lines('Old'))
  const started = performance.now()
  const answer = edit('Write', { file_path: file, content: lines('New') })
  expect(performance.now() - started).toBeLessThan(5_000)
  expect(answer.refuse).toBe(`Edit to notes.txt refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
})

test('a later rules setting merges over an earlier one key by key, and a severity written as a string sets only the severity', () => {
  const dash = String.fromCharCode(0x2014)
  const levels = (global: string, local: string) => {
    write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `export default { plugins: { global: './rules' }, files: ['**/CLAUDE.md'], rules: { 'global/block-em-dashes': ${global} } }\n`)
    write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': ${local} } }\n`)
    return (edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` }).findings as { level: string }[]).map(({ level }) => level)
  }
  expect(levels("{ runs: 'manual' }", "'warn'")).toEqual([])
  expect(levels("'warn'", "{ files: ['**/CLAUDE.md'] }")).toEqual(['warning'])
  expect(levels("'off'", "{ files: ['**/CLAUDE.md'] }")).toEqual([])
})

function git(...args: readonly string[]): void {
  const run = Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: project, env: { ...process.env, HOME: home, GIT_CONFIG_COUNT: '0' } })
  expect(run.stderr.toString()).toBe('')
}

test('rulebook check --staged checks each staged file of any kind as the commit records it, and refuses an error only on a line the commit wrote', () => {
  const dash = String.fromCharCode(0x2014)
  write(join(home, 'config', 'rulebook', 'rules', 'block-console-log.yml'), "description: Don't log to the console.\nlanguage: typescript\nfiles: ['**/*.ts']\nrule:\n  pattern: console.log($$$ARGS)\n")
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\n`)
  git('add', 'CLAUDE.md')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\nNew ${dash} line.\n`)
  write(join(project, 'src', 'app.ts'), 'const a = 1\nconsole.log(a)\n')
  git('add', 'CLAUDE.md', 'src/app.ts')
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\nNew ${dash} line.\nUnstaged ${dash} line.\n`)
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 1,
    stdout: [
      'Commit refused. Fix every error, stage the fix, then commit again.',
      `CLAUDE.md\n  4  error  global/block-em-dashes  Split the sentence at the em dash.\n     > New ${dash} line.`,
      "src/app.ts\n  2  error  global/block-console-log  Don't log to the console.\n     > console.log(a)",
      '2 errors, 0 warnings in 2 files',
      '1 finding in these files was there before this commit. `rulebook check CLAUDE.md` lists it.',
    ].join('\n\n') + '\n',
    stderr: '',
  })
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\nNew line.\n`)
  write(join(project, 'src', 'app.ts'), 'const a = 1\n')
  git('add', 'CLAUDE.md', 'src/app.ts')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 2 files\n\n1 finding in these files was there before this commit. `rulebook check CLAUDE.md` lists it.\n', stderr: '' })
})

test('a manual rule never checks an edit, and checks a commit and a full run', () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-todo.ts'), lineRule("Don't leave TODO.", 'TODO', "runs: 'manual', "))
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'TODO here.\n' })).toEqual(NOTHING)
  write(join(project, 'CLAUDE.md'), 'TODO here.\n')
  git('add', 'CLAUDE.md')
  expect(rulebook(['check', '--staged']).stdout).toBe("Commit refused. Fix every error, stage the fix, then commit again.\n\nCLAUDE.md\n  1  error  global/block-todo  Don't leave TODO.\n     > TODO here.\n\n1 error, 0 warnings in 1 file\n")
  expect(rulebook(['check', '--skip=agentic']).stdout).toContain('1  error  global/block-todo')
})

test("rulebook check --staged refuses a type error the commit causes in a caller it never staged, with the project's own TypeScript", () => {
  write(join(project, '.gitignore'), 'node_modules\n')
  symlinkSync(join(import.meta.dir, '..', 'node_modules'), join(project, 'node_modules'))
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['tsc'] }\n")
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "strict": true }, "include": ["src"] }\n')
  write(join(project, 'src', 'price.ts'), 'export function price(): number {\n  return 1\n}\n')
  write(join(project, 'src', 'checkout.ts'), "import { price } from './price'\n\nexport const total: number = price()\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'src', 'price.ts'), "export function price(): string {\n  return '1'\n}\n")
  git('add', 'src/price.ts')
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 1,
    stdout: [
      'Commit refused. Fix every error, stage the fix, then commit again.',
      "src/checkout.ts\n  3  error  tsc/TS2322  Type 'string' is not assignable to type 'number'.\n     > export const total: number = price()",
      '1 error, 0 warnings in 2 files',
    ].join('\n\n') + '\n',
    stderr: '',
  })
})

function importingProject(): void {
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['oxlint'] }\n")
  write(join(project, '.oxlintrc.json'), '{ "plugins": ["import"], "rules": { "import/named": "error" } }\n')
  write(join(project, 'src', 'lib.js'), 'export const total = 1\nexport const count = 2\n')
  write(join(project, 'src', 'app.js'), "import { count, total } from './lib.js'\n\nexport const sum = count + total\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
}

const TOTAL_REFUSED = {
  code: 1,
  stdout: [
    'Commit refused. Fix every error, stage the fix, then commit again.',
    'src/app.js\n  1  error  oxlint/import/named  named import "total" not found help: Does "./lib.js" have the export "total"?\n     > import { count, total } from \'./lib.js\'',
    '1 error, 0 warnings in 2 files',
  ].join('\n\n') + '\n',
  stderr: '',
}

test('rulebook check --staged refuses an error the commit adds to a file it never staged, and not one HEAD already had', () => {
  importingProject()
  write(join(project, 'src', 'app.js'), "import { count, total } from './lib.js'\nimport { missing } from './lib.js'\n\nexport const sum = count + total + missing\n")
  git('add', 'src/app.js')
  git('commit', '-q', '-m', 'an error HEAD keeps')
  write(join(project, 'src', 'lib.js'), 'export const count = 2\n')
  git('add', 'src/lib.js')
  expect(rulebook(['check', '--staged'])).toEqual(TOTAL_REFUSED)
  write(join(project, 'src', 'lib.js'), 'export const total = 1\nexport const count = 3\n')
  git('add', 'src/lib.js')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
})

test("rulebook check --staged lints the commit's tree, never the working tree", () => {
  importingProject()
  write(join(project, 'src', 'lib.js'), 'export const total = 1\nexport const count = 3\n')
  git('add', 'src/lib.js')
  write(join(project, 'src', 'lib.js'), 'export const count = 3\n')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  git('add', 'src/lib.js')
  write(join(project, 'src', 'app.js'), "import { count } from './lib.js'\n\nexport const sum = count\n")
  expect(rulebook(['check', '--staged'])).toEqual(TOTAL_REFUSED)
})

function magoProject(): string {
  write(join(project, '.gitignore'), 'vendor\nlib/framework\n')
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['mago'] }\n")
  write(join(project, 'mago.toml'), '[source]\npaths = ["src"]\nincludes = ["vendor", "lib/framework"]\n\n[analyzer]\nminimum-fail-level = "Warning"\n')
  write(join(project, 'lib', 'framework', 'functions.php'), '<?php\n\nfunction framework_version(): string\n{\n    return "";\n}\n')
  write(join(project, 'src', 'Total.php'), '<?php\n\necho 1;\n')
  const log = join(home, 'mago.log')
  const mago = write(join(project, 'vendor', 'bin', 'mago'), `#!${process.execPath}
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
appendFileSync(${JSON.stringify(log)}, process.argv[2] + '\\n')
if (existsSync('broken')) {
  console.error('mago crashed')
  process.exit(2)
}
const text = process.argv.includes('--stdin-input') ? readFileSync(0, 'utf8') : readFileSync('src/Total.php', 'utf8')
const missing = (name) => name === 'undefined_call' || (name === 'framework_version' && !existsSync('lib/framework/functions.php'))
const issues = process.argv[2] !== 'analyze' ? [] : text.split('\\n').flatMap((line, index) => [...line.matchAll(/(\\w+)\\(\\);/g)].filter(([, name]) => missing(name)).map(([, name]) => ({ level: 'Warning', code: 'non-existent-function', message: \`Function \\\`\${name}\\\` could not be found.\`, annotations: [{ kind: 'Primary', span: { file_id: { name: 'src/Total.php', size: text.length, file_type: 'Host' }, start: { line: index } } }] })))
console.log(JSON.stringify({ issues }))
process.exit(issues.length === 0 ? 0 : 1)
`)
  chmodSync(mago, 0o755)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  return log
}

test("mago lints a write and analyzes only a commit, reads each finding's file by the name Mago gives it, refuses each issue at its minimum-fail-level, and analyzes the commit with the folders mago.toml includes", () => {
  const log = magoProject()
  expect(edit('Write', { file_path: join(project, 'src', 'Total.php'), content: '<?php\n\nundefined_call();\n' })).toEqual(NOTHING)
  expect(readFileSync(log, 'utf8')).toBe('lint\n')
  write(join(project, 'src', 'Total.php'), '<?php\n\necho framework_version();\n')
  git('add', 'src/Total.php')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  write(join(project, 'src', 'Total.php'), '<?php\n\necho framework_version();\nundefined_call();\n')
  git('add', 'src/Total.php')
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 1,
    stdout: [
      'Commit refused. Fix every error, stage the fix, then commit again.',
      'src/Total.php\n  4  error  mago/non-existent-function  Function `undefined_call` could not be found.\n     > undefined_call();',
      '1 error, 0 warnings in 1 file',
    ].join('\n\n') + '\n',
    stderr: '',
  })
})

test('mago covers the file extensions mago.toml lists in source.extensions, and .php when it lists none', () => {
  const log = magoProject()
  expect(edit('Write', { file_path: join(project, 'src', 'Ledger.phtml'), content: 'class Ledger {}\n' })).toEqual(NOTHING)
  expect(existsSync(log)).toBe(false)
  write(join(project, 'mago.toml'), '[source]\npaths = ["src"]\nextensions = ["php", "phtml"]\n')
  expect(edit('Write', { file_path: join(project, 'src', 'Ledger.phtml'), content: 'class Ledger {}\n' })).toEqual(NOTHING)
  expect(readFileSync(log, 'utf8')).toBe('lint\n')
})

test('a mago.toml that does not parse leaves every other rule checking', () => {
  magoProject()
  write(join(project, 'mago.toml'), '[source\n')
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${String.fromCharCode(0x2014)} now.\n` }).refuse).toContain('global/block-em-dashes')
})

test("programs runs a linter through the project's own command, in the linter's folder, on a write and in a commit's tree", () => {
  const log = magoProject()
  const wrapper = write(join(project, 'scripts', 'mago'), `#!/bin/sh\necho wrapped >> ${JSON.stringify(log)}\nexec vendor/bin/mago "$@"\n`)
  chmodSync(wrapper, 0o755)
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['mago'], programs: { mago: ['scripts/mago'] } }\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'wrap mago')
  expect(edit('Write', { file_path: join(project, 'src', 'Total.php'), content: '<?php\n\necho 2;\n' })).toEqual(NOTHING)
  expect(readFileSync(log, 'utf8')).toBe('wrapped\nlint\n')
})

test("rulebook check --staged runs a linter when the commit changes only the linter's config or a baseline it names", () => {
  const log = magoProject()
  write(join(project, 'mago.toml'), '[source]\npaths = ["src"]\n\n[analyzer]\nbaseline = "mago-baseline.toml"\n')
  write(join(project, 'mago-baseline.toml'), '')
  git('add', '-A')
  git('commit', '-q', '-m', 'baseline')
  writeFileSync(log, '')
  write(join(project, 'mago-baseline.toml'), '# no entries\n')
  git('add', 'mago-baseline.toml')
  expect(rulebook(['check', '--staged']).code).toBe(0)
  expect(readFileSync(log, 'utf8').split('\n').filter((line) => line !== '').sort()).toEqual(['analyze', 'lint'])
})

function toolCall(payload: Record<string, unknown>) {
  const run = rulebook(['call'], JSON.stringify({ hook_event_name: 'PreToolUse', cwd: project, ...payload }), undefined, project, {}, ASK)
  expect(run.stderr).toBe('')
  return JSON.parse(run.stdout) as { refuse?: string; ask?: string; note?: string; failures: string[]; findings: unknown[] } | null
}

test('the call question checks each shell command as @command, so a rule sees every program the line runs, however a wrapper or a codex shell carries it', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-npx.ts'), "export default { description: 'Run the project scripts, never npx.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'npx') context.report({ node: command }) } }) }\n")
  const refusal = (line: string) => `Command refused. Fix every error, then send it again.\n\n  1  error  app/block-npx  Run the project scripts, never npx.\n     > ${line}`
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'npx tsc', description: 'Type-check' } })?.refuse).toBe(refusal('npx tsc'))
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'sudo env CI=1 /usr/local/bin/npx tsc' } })?.refuse).toBe(refusal('sudo env CI=1 /usr/local/bin/npx tsc'))
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'bash -c "npx tsc"' } })?.refuse).toBe(refusal('bash -c "npx tsc"'))
  expect(toolCall({ tool_name: 'shell_command', tool_input: { command: ['/bin/zsh', '-lc', 'npx tsc'] } })?.refuse).toBe(refusal('npx tsc'))
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'bun run check', description: 'npx would be slower' } })).toEqual(NOTHING)
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'git commit -m "drop npx"' } })).toEqual(NOTHING)
  expect(toolCall({ tool_name: 'Read', tool_input: { file_path: 'x' } })).toBeNull()
})

test('a Command names the command that runs it, so a rule tells an rm the shell runs from one sudo, xargs, or find runs', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-run-rm.ts'), "export default { description: 'Run rm yourself.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'rm' && command.runner !== undefined) context.report({ node: command }) } }) }\n")
  for (const line of ['sudo rm x', 'ls | xargs rm', 'find build -exec rm {} \\;', 'sudo bash -c "rm x"']) expect(toolCall({ tool_name: 'Bash', tool_input: { command: line } })?.refuse).toContain('app/block-run-rm')
  for (const line of ['rm x', 'echo $(rm x)', '(rm x)', 'cd build && rm x']) expect(toolCall({ tool_name: 'Bash', tool_input: { command: line } })).toEqual(NOTHING)
})

test("a Command's folder is the absolute folder it runs in, from the call's folder, so a rule reads the same folder in the server as in a fresh process", () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-build-rm.ts'), "import { join } from 'node:path'\nexport default { description: 'Delete nothing in src/build.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'rm' && command.folder === join(context.root, 'src', 'build')) context.report({ node: command }) } }) }\n")
  const src = join(project, 'src')
  mkdirSync(join(src, 'build'), { recursive: true })
  for (const [cwd, line] of [[src, 'cd build && rm x'], [join(src, 'build'), 'rm x'], [project, 'cd ~/project/src/build && rm x'], [project, 'cd $HOME/project/src/build && rm x']]) expect(toolCall({ tool_name: 'Bash', tool_input: { command: line }, cwd })?.refuse).toContain('app/block-build-rm')
  for (const [cwd, line] of [[src, 'rm x'], [project, 'cd build && rm x']]) expect(toolCall({ tool_name: 'Bash', tool_input: { command: line }, cwd })).toEqual(NOTHING)
})

test('a rule reads who makes the call, and a finding on the root of the file refuses an edit whatever lines it writes', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-reviewer-writes.ts'), "export default { description: 'A reviewer never writes.', files: ['**', '@command'], create: (context) => { if (context.call?.agentType === 'reviewer' && context.call.agentId !== undefined) context.report({ node: context.sourceCode.ast }); return {} } }\n")
  const file = write(join(project, 'notes.md'), 'One.\nTwo.\n')
  const reviewer = { session_id: 'session', agent_type: 'reviewer', agent_id: 'agent-1' }
  expect(toolCall({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Two.', new_string: 'Three.' }, ...reviewer })?.refuse).toContain('app/block-reviewer-writes')
  expect(toolCall({ tool_name: 'NotebookEdit', tool_input: { notebook_path: join(project, 'book.ipynb'), new_source: 'x = 1' }, ...reviewer })?.refuse).toContain('app/block-reviewer-writes')
  expect(toolCall({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Four.', new_string: 'Five.' }, ...reviewer })?.refuse).toBe('Edit to notes.md refused. Fix every error, then edit again.\n\n  1  error  app/block-reviewer-writes  A reviewer never writes.')
  expect(toolCall({ tool_name: 'Edit', tool_input: { file_path: join(project, 'missing.md'), old_string: 'One.', new_string: 'Two.' }, ...reviewer })?.refuse).toContain('app/block-reviewer-writes')
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'ls' }, ...reviewer })?.refuse).toContain('app/block-reviewer-writes')
  expect(toolCall({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Two.', new_string: 'Three.' }, session_id: 'session', agent_type: 'reviewer' })).toEqual(NOTHING)
})

test('a reply rule reads which session wrote the reply, so a rule for one session refuses no other session', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'require-tick-report.ts'), "export default { description: 'The orchestrator reports each tick.', files: ['@reply'], create: (context) => { if (context.call?.session === 'orchestrator' && context.call.transcriptPath === '/transcripts/orchestrator.jsonl' && !context.sourceCode.text.includes('Tick')) context.report({ node: context.sourceCode.ast }); return {} } }\n")
  const stop = (input: Record<string, unknown>) => JSON.parse(rulebook(['stop'], JSON.stringify({ cwd: project, reply: 'Done.', ...input }), undefined, project, {}, ASK).stdout) as { refuse?: string }
  expect(stop({ session_id: 'orchestrator', transcript_path: '/transcripts/orchestrator.jsonl' }).refuse).toContain('app/require-tick-report')
  expect(stop({ session_id: 'builder', transcript_path: '/transcripts/builder.jsonl' }).refuse).toBeUndefined()
  expect(stop({ session_id: 'orchestrator', transcript_path: '/transcripts/orchestrator.jsonl', reply: 'Tick 4 done.' }).refuse).toBeUndefined()
})

const ENGINEER = ['engineer']
const ORCHESTRATOR = ['orchestrator']

test('a pattern and a script rule with roles refuse a session that holds one of them, and pass every other session, a full run, and a session with no role', () => {
  patternProject('block-pushes', "description: Never push.\nroles: [engineer, analyst]\ncommand: git push\ninvalid: ['git push']\n")
  write(join(project, 'rules', 'block-todo.ts'), lineRule("Don't leave TODO.", 'TODO', "files: ['**/*.md'], roles: ['engineer'], "))
  write(join(project, 'rules', 'block-stash.yml'), 'description: Never stash.\ncommand: git stash\n')
  const command = (line: string, roles?: readonly string[]) => toolCall({ tool_name: 'Bash', tool_input: { command: line }, ...(roles === undefined ? {} : { roles }) })?.refuse
  const notes = join(project, 'notes.md')
  const writes = (roles?: readonly string[]) => toolCall({ tool_name: 'Write', tool_input: { file_path: notes, content: 'TODO\n' }, ...(roles === undefined ? {} : { roles }) })?.refuse
  expect(command('git push', ENGINEER)).toContain('app/block-pushes')
  expect(command('git push', ['reviewer', 'analyst'])).toContain('app/block-pushes')
  expect(writes(ENGINEER)).toContain('app/block-todo')
  for (const roles of [ORCHESTRATOR, [], undefined]) expect([command('git push', roles), writes(roles)]).toEqual([undefined, undefined])
  for (const roles of [ENGINEER, ORCHESTRATOR, undefined]) expect(command('git stash', roles)).toContain('app/block-stash')
  write(notes, 'TODO\n')
  expect(rulebook(['check', '--skip=agentic'])).toMatchObject({ code: 0, stdout: expect.not.stringContaining('block-todo') })
})

test('an agentic rule with roles starts Claude Code only for a session that holds one of them, and a reply rule with roles refuses only their replies', () => {
  agenticRule('require-true-facts', 'roles: engineer, analyst')
  write(join(home, 'config', 'rulebook', 'rules', 'block-hedged-replies.ts'), lineRule("Don't hedge a reply.", 'maybe', "files: ['@reply'], roles: ['engineer'], "))
  const claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"The code says otherwise."}]}}')
  const ask = (question: string, input: Record<string, unknown>) => (JSON.parse(rulebook([question], JSON.stringify({ cwd: project, ...input }), claude, project, {}, ASK).stdout) as { refuse?: string }).refuse
  const fact = { tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' } }
  expect(ask('call', { ...fact, roles: ORCHESTRATOR })).toBeUndefined()
  expect(existsSync(calls)).toBe(false)
  expect(ask('call', { ...fact, roles: ENGINEER })).toContain('global/require-true-facts')
  expect(ask('stop', { reply: 'It works, maybe.', roles: ENGINEER })).toContain('global/block-hedged-replies')
  expect(ask('stop', { reply: 'It works, maybe.', roles: ORCHESTRATOR })).toBeUndefined()
})

test("a rule's roles show in inspect rules, its rule test still runs, and its valid command contradicts only a rule for a role they share", () => {
  const rule = patternProject('allow-status', "description: Never stash.\ncommand: git stash\nvalid: ['git status']\nroles: [orchestrator]\n")
  write(join(project, 'rules', 'block-git.yml'), 'description: Never run git.\ncommand: git\nroles: [engineer]\n')
  write(join(project, 'rules', 'block-todo.ts'), lineRule("Don't leave TODO.", 'TODO', "files: ['docs/*.md'], roles: ['engineer'], "))
  const { folders } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; roles?: string[] }[] }[] }
  expect(folders[0]?.rules.filter(({ id }) => id.startsWith('app/') || id === 'global/block-em-dashes').map(({ id, roles }) => [id, roles])).toEqual([['global/block-em-dashes', undefined], ['app/allow-status', ORCHESTRATOR], ['app/block-git', ENGINEER], ['app/block-todo', ENGINEER]])
  expect(rulebook(['check', '--skip=agentic', rule]).code).toBe(0)
  write(join(project, 'rules', 'block-git.yml'), 'description: Never run git.\ncommand: git\nroles: [engineer, orchestrator]\n')
  expect(rulebook(['check', '--skip=agentic', rule]).stdout).toContain('app/block-git refuses this valid example of app/allow-status')
  const ruleTest = write(join(project, 'tests', 'todo.md'), '<!-- rulebook-expect app/block-todo -->\nTODO\n')
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, tests: ['tests/*.md'] }\n")
  expect(rulebook(['check', '--skip=agentic', ruleTest])).toMatchObject({ code: 0 })
})

const BROKEN_INTAKE_RULE =(keys: string) => `export default { description: "Don't write the intake file from a shell command.", files: ['@command'], ${keys} create: () => { throw new Error('SHARP_LOOP is not set.') } }\n`

test('a guard rule that throws refuses the call it covers unless its failurePolicy is ignore, so a broken setup never lets a guarded call through', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'fail',"))
  const sed = { tool_name: 'Bash', tool_input: { command: "sed -i '' 's/a/b/' $SHARP_LOOP/intake.md" } }
  expect(toolCall(sed)?.refuse).toBe("Command refused. Fix every error, then send it again.\n\n  1  error  app/block-intake-shell-writes  The rule did not run: SHARP_LOOP is not set.\n     > sed -i '' 's/a/b/' $SHARP_LOOP/intake.md")
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE(''))
  expect(toolCall(sed)?.refuse).toContain('app/block-intake-shell-writes  The rule did not run: SHARP_LOOP is not set.')
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'ignore',"))
  expect(toolCall(sed)).toMatchObject({ failures: ['app/block-intake-shell-writes did not run on @command: SHARP_LOOP is not set.'] })
  expect(toolCall(sed)?.refuse).toBeUndefined()
})

test('a rule checks its matchConditions before it runs, so a rule that fails refuses only the calls it is about', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'fail', matchConditions: [{ name: 'names-intake', expression: (context) => context.sourceCode.text.includes('intake.md') }],"))
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'ln -s ../../.claude/settings.local.json .claude/settings.local.json' } })).toEqual(NOTHING)
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: "sed -i '' 's/a/b/' $SHARP_LOOP/intake.md" } })?.refuse).toContain('app/block-intake-shell-writes  The rule did not run: SHARP_LOOP is not set.')
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'fail', matchConditions: [{ name: 'reads-loop', expression: () => { throw new Error('the loop folder is gone.') } }, { name: 'names-intake', expression: (context) => context.sourceCode.text.includes('intake.md') }],"))
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'ls' } })).toEqual(NOTHING)
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'cat intake.md' } })?.refuse).toContain('app/block-intake-shell-writes  The rule did not run: the match condition reads-loop failed: the loop folder is gone.')
})

test('a rule that failed never refuses a write to a rulebook config or rule file, and a rule that ran still checks them', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-setup-specifics.ts'), "export default { description: 'Name no private setting.', files: ['**'], failurePolicy: 'fail', create: () => { throw new Error('SHARP_FROZEN is not set.') } }\n")
  write(join(project, 'rules', 'block-rules-off.ts'), "export default { description: 'Turn no rule off.', files: ['rulebook.config.ts'], create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes(\"'off'\")) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n")
  const config = "export default { plugins: { app: './rules' }, rules: { 'app/block-setup-specifics': { failurePolicy: 'ignore' } } }\n"
  expect(edit('Write', { file_path: join(project, 'rulebook.config.ts'), content: config })).toEqual({ note: 'Edit to rulebook.config.ts allowed, but not every rule checked it:\n\napp/block-setup-specifics did not run on rulebook.config.ts: SHARP_FROZEN is not set.', failures: ['app/block-setup-specifics did not run on rulebook.config.ts: SHARP_FROZEN is not set.'], findings: [] })
  expect(edit('Write', { file_path: join(project, 'rules', 'block-setup-specifics.ts'), content: "export default { description: 'Name no private setting.', files: ['**'], create: () => ({}) }\n" }).refuse).toBeUndefined()
  expect(edit('Write', { file_path: join(project, 'notes.md'), content: 'Notes.\n' }).refuse).toContain('app/block-setup-specifics  The rule did not run: SHARP_FROZEN is not set.')
  expect(edit('Write', { file_path: join(project, 'rulebook.config.ts'), content: "export default { plugins: { app: './rules' }, rules: { 'app/block-setup-specifics': 'off' } }\n" }).refuse).toContain('app/block-rules-off')
})

const LONG_RULE ="export default { description: 'Keep a note under 20 characters.', files: ['**/*.md'], create: ({ sourceCode, previous, report }) => { const { length } = sourceCode.text; if (length >= 20 && length > (previous?.text.length ?? 0)) report({ node: sourceCode.ast }); return {} } }\n"

test('a rule reads the file before the write, so a rule about the whole file refuses only a write that makes it worse', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-long-notes.ts'), LONG_RULE)
  const file = write(join(project, 'notes.md'), 'One two three four five.\n')
  expect(edit('Edit', { file_path: file, old_string: 'five', new_string: 'six' })).toEqual(NOTHING)
  expect(edit('Edit', { file_path: file, old_string: 'five', new_string: 'FIVE' })).toEqual(NOTHING)
  expect(edit('Edit', { file_path: file, old_string: 'five', new_string: 'five six' }).refuse).toContain('1  error  app/block-long-notes  Keep a note under 20 characters.')
  expect(edit('Write', { file_path: join(project, 'new.md'), content: 'One two three four five.\n' }).refuse).toContain('app/block-long-notes')
  expect(rulebook(['check', 'notes.md']).stdout).toContain('1  error  app/block-long-notes  Keep a note under 20 characters.')

  git('init', '-q')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(file, 'One two three.\n')
  git('add', 'notes.md')
  expect(rulebook(['check', '--staged']).code).toBe(0)
  write(file, 'One two three four five six.\n')
  git('add', 'notes.md')
  expect(rulebook(['check', '--staged']).code).toBe(1)
})

test('a rulebook-expect comment on the last line of a rule test expects a flag on the whole file', () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-long-notes.ts'), "export default { description: 'Keep a note under 4 lines.', files: ['**/*.md'], create: ({ sourceCode, report }) => { if (sourceCode.lines.length >= 4) report({ node: sourceCode.ast }); return {} } }\n")
  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'block-long-notes.md'), 'One.\nTwo.\n\n<!-- rulebook-expect global/block-long-notes -->\n')
  expect(rulebook(['check', '--skip=agentic', ruleTest])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  write(ruleTest, 'One.\n<!-- rulebook-expect global/block-long-notes -->\n')
  expect(rulebook(['check', '--skip=agentic', ruleTest]).stdout).toContain('This rulebook-expect comment expects global/block-long-notes to flag the whole file, and it does not.')
  write(ruleTest, '<!-- rulebook-expect global/block-long-notes -->\nOne.\n')
  expect(rulebook(['check', '--skip=agentic', ruleTest]).stdout).toContain('This rulebook-expect comment expects global/block-long-notes to flag line 2, and it does not.')
})

test('the call question answers a warning on a Write as a note for the agent', () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'warn' } }\n")
  expect(toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` } })?.note).toContain('1  warning  global/block-em-dashes')
})

test('a script rule reads the project root, so it can read any project file', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'require-changelog.ts'), "import { existsSync } from 'node:fs'\nimport { join } from 'node:path'\nexport default { description: 'Keep a CHANGELOG.md beside the code.', files: ['src/**'], create: (context) => { if (!existsSync(join(context.root, 'CHANGELOG.md'))) context.report({ node: context.sourceCode.ast }); return {} } }\n")
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const a = 1\n' }).refuse).toContain('1  error  app/require-changelog  Keep a CHANGELOG.md beside the code.')
  write(join(project, 'CHANGELOG.md'), '# Changelog\n')
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const a = 1\n' })).toEqual(NOTHING)
})

test("rulebook check --staged shows each error of a linter that failed on HEAD's tree as a warning, and names the failure", () => {
  magoProject()
  write(join(project, 'broken'), '')
  git('add', 'broken')
  git('commit', '-q', '-m', 'mago fails here')
  git('rm', '-q', 'broken')
  write(join(project, 'src', 'Total.php'), '<?php\n\nundefined_call();\n')
  git('add', 'src/Total.php')
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 0,
    stdout: [
      'src/Total.php\n  3  warning  mago/non-existent-function  Function `undefined_call` could not be found.\n     > undefined_call();',
      'mago did not run on HEAD:mago.toml: it exited 2: mago crashed',
      '0 errors, 1 warning in 2 files',
    ].join('\n\n') + '\n',
    stderr: '',
  })
})

test('rulebook check --staged checks a renamed file against its text at its old path, so its old errors never refuse the rename', () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'a', 'CLAUDE.md'), `Old ${dash} line.\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  git('mv', 'a', 'b')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n\n1 finding in these files was there before this commit. `rulebook check b/CLAUDE.md` lists it.\n', stderr: '' })
})

test('a rule with no files, in a project whose configs list no files, is named as checking no file', () => {
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), 'export default {}\n')
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-todo.ts'), "export default { description: \"Don't leave TODO.\", create: () => ({}) }\n")
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe("The rule app/block-todo has no files, and no config lists files, so it checks no file. Give the rule files, such as files: ['**/*.ts'].\n\n0 errors, 0 warnings in 0 files\n")
})

test("existingErrors: 'error' refuses a commit for an error a staged file already had", () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), "export default { existingErrors: 'error' }\n")
  write(join(project, 'CLAUDE.md'), `Old ${dash} line.\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'CLAUDE.md'), `Old ${dash} line.\nNew line.\n`)
  git('add', 'CLAUDE.md')
  expect(rulebook(['check', '--staged'])).toMatchObject({ code: 1, stdout: expect.stringContaining('1  error  global/block-em-dashes') })
})

test('a script rule with a key rulebook does not read fails to load and names the key', () => {
  const rule = write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", severty: 'warn', create: () => ({}) }\n`)
  expect(rulebook(['check', '--skip=agentic'])).toEqual({ code: 1, stdout: `${rule}: rulebook does not read the key "severty". It reads description, message, fix, files, roles, severity, runs, failurePolicy, metadata, matchConditions, create. The rule global/block-x checks nothing until it loads.\n\n0 errors, 0 warnings in 0 files\n`, stderr: '' })
})

test('a rule in each of the three kinds carries metadata that rulebook lists and never reads, and metadata that is not a map fails the rule', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-x.ts'), "export default { description: \"Don't write x.\", files: ['**/*.md'], metadata: { mode: 'propose', owner: { team: 'docs' } }, create: () => ({}) }\n")
  write(join(project, 'rules', 'block-y.yml'), 'description: Don\'t log.\nfiles: ["**/*.ts"]\nlanguage: typescript\nrule:\n  pattern: console.log($$$A)\nmetadata:\n  mode: build\n')
  const broken = write(join(project, 'rules', 'block-z.ts'), "export default { description: \"Don't write z.\", files: ['**/*.md'], metadata: 'propose', create: () => ({}) }\n")
  const { folders, failures } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; metadata: unknown }[] }[]; failures: string[] }
  expect(folders[0]?.rules.filter(({ id }) => id.startsWith('app/')).map(({ id, metadata }) => ({ id, metadata }))).toEqual([{ id: 'app/block-x', metadata: { mode: 'propose', owner: { team: 'docs' } } }, { id: 'app/block-y', metadata: { mode: 'build' } }])
  expect(failures).toEqual([`${broken}: metadata is a map of keys, such as { mode: "propose" }, that rulebook passes on and never reads. The rule app/block-z checks nothing until it loads.`])
})

test("an ask rule asks the person before an agent's call, and counts as an error where nobody can answer: a commit, rulebook check, or a reply", () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'ask-before-pushing.ts'), "export default { description: 'Ask before pushing.', files: ['@command', '@reply', 'docs/**'], severity: 'ask', create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes('git push')) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n")
  const ask = 'Command needs your approval:\n\n  1  ask  app/ask-before-pushing  Ask before pushing.\n     > git push'
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'git push' } })?.ask).toBe(ask)
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'git status' } })).toEqual(NOTHING)
  expect(edit('Write', { file_path: join(project, 'docs', 'deploy.md'), content: 'Run git push.\n' })).toMatchObject({ ask: 'Edit to docs/deploy.md needs your approval:\n\n  1  ask  app/ask-before-pushing  Ask before pushing.\n     > Run git push.' })
  expect(rulebook(['check', '--stdin-file-path=@reply'], 'Then git push.\n')).toEqual({ code: 1, stdout: 'Reply refused. Fix every error, then write the whole reply again.\n\n  1  error  app/ask-before-pushing  Ask before pushing.\n     > Then git push.\n', stderr: '' })
  write(join(project, 'docs', 'deploy.md'), 'Run git push.\n')
  expect(rulebook(['check', 'docs/deploy.md'])).toMatchObject({ code: 1, stdout: expect.stringContaining('1  error  app/ask-before-pushing') })
})

test("the rules a question names override every config for that one check, as a later config would, and leave the next check alone", () => {
  const dash = String.fromCharCode(0x2014)
  const ask = (rules: Record<string, string>) => JSON.parse(rulebook(['call'], JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} probably.\n` }, cwd: project, rules }), undefined, project, {}, ASK).stdout) as { refuse?: string; ask?: string; note?: string; failures: string[]; findings: unknown[] }
  expect(ask({ 'global/block-em-dashes': 'off', 'global/block-hedging': 'off' })).toEqual(NOTHING)
  expect(ask({ 'global/block-em-dashes': 'warn' }).note).toContain('1  warning  global/block-em-dashes')
  expect(ask({ 'global/block-em-dashes': 'off', 'global/block-hedging': 'ask' }).ask).toContain('1  ask  global/block-hedging')
  expect(ask({ 'app/not-a-rule': 'off' }).refuse).toContain('1  error  global/block-em-dashes')
  expect(ask({}).refuse).toContain('1  error  global/block-em-dashes')
  const bad = rulebook(['call'], JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: 'x\n' }, cwd: project, rules: { 'global/block-em-dashes': 'never' } }), undefined, project, {}, ASK)
  expect(bad.stderr).toContain(`"rules" maps each rule name to "error", "warn", "ask", "shadow", or "off", as a config's rules do.`)
})

test('a rule whose visitor names no node kind of any language fails to run and names what a visitor names', () => {
  const rule = write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", create: () => ({ call_expresion: () => {} }) }\n`)
  write(join(project, 'CLAUDE.md'), 'Run it.\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toContain(`global/block-x  The rule did not run: ${rule}: create returns the visitor "call_expresion", which names no node. A visitor names Command or a node kind of typescript, tsx, javascript, html, css, php, python, bash, lua, json, yaml, toml, markdown, rust.`)
})

test("a rule reads a Markdown file's tree, so a prose rule can leave code blocks alone", () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", create: (context) => {
  const code = new Set(context.sourceCode.ast.findAll({ rule: { kind: 'fenced_code_block' } }).flatMap((block) => { const { start, end } = block.range(); return Array.from({ length: end.line - start.line + (end.column === 0 ? 0 : 1) }, (_, index) => start.line + 1 + index) }))
  context.sourceCode.lines.forEach((text, index) => { if (!code.has(index + 1) && text.includes('x')) context.report({ loc: { start: { line: index + 1, column: text.indexOf('x') } } }) })
  return {}
} }\n`)
  write(join(project, 'CLAUDE.md'), 'Run x.\n\n```sh\nrun x\n```\n\n  ~~~\n  x\n  ~~~\nAfter x.\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe("CLAUDE.md\n   1  error  global/block-x  Don't write x.\n      > Run x.\n  10  error  global/block-x  Don't write x.\n      > After x.\n\n2 errors, 0 warnings in 1 file\n")
})

test("a rule's node kind visitors run on each language's tree, so one rule finds a call in TypeScript, PHP, Python, and Rust and passes a string that names it", () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-sleep.ts'), `export default { description: "Don't sleep.", files: ['src/**'], create: (context) => {
  const check = (call) => { if (/sleep$/.test(call.text().split('(')[0])) context.report({ node: call }) }
  return { call_expression: check, call: check, function_call_expression: check, program: () => {} }
} }\n`)
  write(join(project, 'src', 'pay.ts'), "const label = 'sleep(1)'\nawait Bun.sleep(500)\n")
  write(join(project, 'src', 'Pay.php'), "<?php\n$label = 'sleep(1)';\nsleep(2);\n")
  write(join(project, 'src', 'pay.py'), "label = 'sleep(1)'\ntime.sleep(1)\n")
  write(join(project, 'src', 'pay.rs'), 'fn pay() {\n    let label = "sleep(1)";\n    thread::sleep(d);\n}\n')
  write(join(project, 'src', 'notes.txt'), 'sleep(1)\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe([
    "src/Pay.php\n  3  error  app/block-sleep  Don't sleep.\n     > sleep(2);",
    "src/pay.py\n  2  error  app/block-sleep  Don't sleep.\n     > time.sleep(1)",
    "src/pay.rs\n  3  error  app/block-sleep  Don't sleep.\n     > thread::sleep(d);",
    "src/pay.ts\n  2  error  app/block-sleep  Don't sleep.\n     > await Bun.sleep(500)",
    '4 errors, 0 warnings in 5 files\n',
  ].join('\n\n'))
})

test('a file with no extension parses in the language its shebang names, as GitHub Linguist picks it, so a script in bin/ meets its language rules', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-loops.ts'), `export default { description: "Don't loop.", files: ['bin/**'], create: (context) => ({ for_statement: (loop) => context.report({ node: loop }) }) }\n`)
  write(join(project, 'bin', 'test'), '#!/usr/bin/env bash\nfor file in *; do echo "$file"; done\n')
  write(join(project, 'bin', 'build'), '#!/bin/sh\nfor file in *; do echo "$file"; done\n')
  write(join(project, 'bin', 'report'), '#!/usr/bin/env -S python3.12 -u\nfor row in rows:\n    print(row)\n')
  write(join(project, 'bin', 'notes'), 'for file in *; do echo "$file"; done\n')
  expect(rulebook(['check', '--skip=agentic']).stdout).toBe([
    "bin/build\n  2  error  app/block-loops  Don't loop.\n     > for file in *; do echo \"$file\"; done",
    "bin/report\n  2  error  app/block-loops  Don't loop.\n     > for row in rows:",
    "bin/test\n  2  error  app/block-loops  Don't loop.\n     > for file in *; do echo \"$file\"; done",
    '3 errors, 0 warnings in 4 files\n',
  ].join('\n\n'))
})

function patternProject(name: string, yaml: string): string {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  return write(join(project, 'rules', `${name}.yml`), yaml)
}

test('a command rule refuses each command its patterns match, words in order and flags anywhere, and leaves out each "!" pattern', () => {
  patternProject('block-git-stash', "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\n")
  for (const line of ['git stash', 'git stash push -m x', 'cd a && /usr/bin/git stash', 'sudo git stash pop']) expect(toolCall({ tool_name: 'Bash', tool_input: { command: line } })?.refuse).toContain('app/block-git-stash')
  for (const line of ['git stash list', 'git status', 'echo git stash']) expect(toolCall({ tool_name: 'Bash', tool_input: { command: line } })).toEqual(NOTHING)
})

test('a regex rule flags each line its regular expression matches', () => {
  patternProject('block-todo', "description: Don't leave TODO.\nfiles: ['**/CLAUDE.md']\nregex: '\\bTODO\\b'\n")
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'One.\nTODO two.\nTODOS three.\n' }).refuse).toContain('  2  error  app/block-todo')
})

test('a pattern rule with only files refuses every agent write to them, and a full run leaves the files alone', () => {
  patternProject('block-generated', "description: Change the generator, never its output.\nfiles: ['generated/**']\n")
  write(join(project, 'generated', 'api.ts'), 'export const a = 1\n')
  expect(toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'generated', 'api.ts'), content: 'x\n' } })?.refuse).toContain('app/block-generated')
  expect(toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'src', 'api.ts'), content: 'x\n' } })).toEqual(NOTHING)
  expect(rulebook(['check', '--skip=agentic']).stdout).not.toContain('app/block-generated')
})

test('a full run proves each pattern rule against its valid and invalid examples, and names a valid command another rule refuses', () => {
  const rule = patternProject('block-git-stash', "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\nvalid: ['git stash list', 'git status']\ninvalid: ['git stash pop']\n")
  expect(rulebook(['check', '--skip=agentic', rule])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  write(rule, "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\nvalid: ['git stash list', 'git stash drop']\ninvalid: ['git status']\n")
  const run = rulebook(['check', '--skip=agentic'])
  expect(run.code).toBe(1)
  expect(run.stdout).toContain('app/block-git-stash flags this valid example. Narrow the rule, or move the example to invalid.')
  expect(run.stdout).toContain('app/block-git-stash does not flag this invalid example. Widen the rule, or move the example to valid.')
  write(join(project, 'rules', 'block-git.yml'), "description: Never run git.\ncommand: git\n")
  write(rule, "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\nvalid: ['git stash list']\n")
  expect(rulebook(['check', '--skip=agentic', rule]).stdout).toContain('app/block-git refuses this valid example of app/block-git-stash, so the two rules contradict each other.')
})

test('a shadow rule refuses nothing, and logs what it would have refused', () => {
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'shadow' } }\n")
  const answer = rulebook(['call'], JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: 'Run it — now.\n' }, cwd: project, session_id: 's1' }), undefined, project, {}, ASK)
  const parsed = JSON.parse(answer.stdout) as { refuse?: string; findings: { level: string }[] }
  expect([parsed.refuse, parsed.findings.map(({ level }) => level)]).toEqual([undefined, ['shadow']])
  const events = readFileSync(join(home, 'state', 'events.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { kind: string; subject: string; rules: string[] })
  expect(events.map(({ kind, subject, rules }) => ({ kind, subject, rules }))).toEqual([{ kind: 'shadow', subject: 'CLAUDE.md', rules: ['global/block-em-dashes'] }])
  write(join(project, 'CLAUDE.md'), `Run it ${String.fromCharCode(0x2014)} now.\n`)
  expect(rulebook(['check', '--skip=agentic']).stdout).toContain('0 errors, 0 warnings, 1 shadow in 1 file')
})

test("a rule's fix shows under each finding", () => {
  patternProject('block-todo', "description: Don't leave TODO.\nfix: Open an issue and link it instead.\nfiles: ['**/CLAUDE.md']\nregex: TODO\n")
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'TODO here.\n' }).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  app/block-todo  Don\'t leave TODO.\n     > TODO here.\n     fix: Open an issue and link it instead.')
})

test('the same refusal again in one session says which attempt it is, and a different refusal starts over', () => {
  const send = (content: string) => toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content }, session_id: 's1' })?.refuse ?? ''
  expect(send('Run it — now.\n')).toStartWith('Edit to CLAUDE.md refused.')
  expect(send('Run it — now.\n')).toStartWith('Refused again (attempt 2) for the same errors.')
  expect(send('Run it — now.\n')).toStartWith('Refused again (attempt 3) for the same errors.')
  expect(send('Go — there.\n')).toStartWith('Edit to CLAUDE.md refused.')
})

test('an approval lets one refused call through once, and the next one is refused', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-git-push.yml'), "description: Ask before pushing.\ncommand: git push\n")
  write(join(home, 'state', 'approvals', '1.json'), JSON.stringify({ subject: 'git push', expires: Date.now() + 60_000 }))
  write(join(home, 'state', 'approvals', '2.json'), JSON.stringify({ subject: 'git push --force', expires: Date.now() - 1 }))
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'git push' } })?.note).toBe('git push was allowed once, because a person ran `rulebook approve` for it.')
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'git push' } })?.refuse).toContain('app/block-git-push')
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'git push --force' } })?.refuse).toContain('app/block-git-push')
  expect(existsSync(join(home, 'state', 'approvals', '2.json'))).toBe(false)
})

test('an agent never approves its own call', () => {
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'rulebook approve "git push"' } })?.refuse).toContain('rulebook/no-self-approval')
  expect(toolCall({ tool_name: 'Bash', tool_input: { command: 'rulebook status' } })).toEqual(NOTHING)
})

test('a finish rule refuses the end of a turn whose last edit came after the last passing run, and a failed run never counts', () => {
  patternProject('require-tests', "description: Run the tests after the last edit.\nfinish: { run: 'bun test', after: ['src/**'] }\nvalid: ['edit src/a.ts -> run bun test']\ninvalid: ['run bun test -> edit src/a.ts']\n")
  const session = { session_id: 's1' }
  const record = (tool_name: string, tool_input: Record<string, unknown>, success = true, output = '') => rulebook(['record'], JSON.stringify({ tool_name, tool_input, cwd: project, success, output, ...session }), undefined, project, {}, ASK)
  const finish = () => JSON.parse(rulebook(['stop'], JSON.stringify({ cwd: project, ...session }), undefined, project, {}, ASK).stdout) as { refuse?: string }
  expect(finish().refuse).toBeUndefined()
  record('Write', { file_path: join(project, 'notes.md'), content: 'x\n' })
  expect(finish().refuse).toBeUndefined()
  record('Write', { file_path: join(project, 'src', 'a.ts'), content: 'x\n' })
  expect(finish().refuse).toContain('app/require-tests')
  record('Bash', { command: 'bun test' }, false)
  expect(finish().refuse).toContain('app/require-tests')
  record('Bash', { command: 'bun test | tail -5' }, true, '3 pass\n1 fail\n1 failed')
  expect(finish().refuse).toContain('app/require-tests')
  record('Bash', { command: 'bun test' })
  expect(finish().refuse).toBeUndefined()
  expect(rulebook(['check', '--skip=agentic', join(project, 'rules', 'require-tests.yml')]).code).toBe(0)
})

test('recommended warns on a link, a path, a script, or a package manager the project does not have', () => {
  write(join(project, 'package.json'), JSON.stringify({ scripts: { test: 'bun test' } }))
  write(join(project, 'bun.lock'), '')
  write(join(project, 'docs', 'guide.md'), '# Guide\n')
  write(join(project, 'tools', 'package.json'), JSON.stringify({ scripts: { build: 'bun build.ts' } }))
  write(join(project, 'tools', 'src', 'main.ts'), '')
  const note = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: ['See [the guide](docs/guide.md) and [setup](docs/setup.md).', 'Read `docs/guide.md` and `docs/old.md`.', 'Run `bun run test`, then `bun run lint`.', 'Install with `npm install`.', 'For example `docs/new.md` holds it.', 'In `tools/`, `bun run build` compiles `src/main.ts`.'].join('\n') }).note ?? ''
  expect(note.split('\n').filter((line) => /^\s+\d+\s+warning/.test(line)).map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    '1 warning rulebook/broken-links The link names docs/setup.md, which does not exist. Fix the path or remove the link.',
    '2 warning rulebook/stale-references `docs/old.md` does not exist. Fix the name, or remove the reference.',
    '3 warning rulebook/stale-references `bun run lint` runs the script lint, which package.json does not hold.',
    "4 warning rulebook/toolchain-contradictions This line runs npm, and this project's lockfile belongs to bun. Run bun instead.",
  ])
})

test('check --ci fails on each rule weaker than at the base commit, and passes one whose config gives the reason', () => {
  const git = (...args: string[]) => expect(Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project }).exitCode).toBe(0)
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-git-stash.yml'), "description: Commit instead of stashing.\ncommand: git stash\ninvalid: ['git stash pop']\n")
  write(join(project, 'rules', 'block-todo.yml'), "description: Don't leave TODO.\nfiles: ['**/*.md']\nregex: TODO\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'base')
  git('branch', 'base')
  expect(rulebook(['check', '--skip=agentic', '--ci=base']).code).toBe(0)
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'app/block-todo': { severity: 'warn', files: ['docs/**/*.md'] } } }\n")
  write(join(project, 'rules', 'block-git-stash.yml'), "description: Commit instead of stashing.\ncommand: git stash list\n")
  git('commit', '-q', '-am', 'weaken')
  const run = rulebook(['check', '--skip=agentic', '--ci=base'])
  expect(run.code).toBe(1)
  expect(run.stdout.split('\n').filter((line) => line.includes('rulebook/no-weakening')).map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    'error rulebook/no-weakening app/block-git-stash no longer flags the invalid example "git stash pop" it flagged at base. Give the change a reason in the config\'s rules["app/block-git-stash"].reason, or undo it.',
    'error rulebook/no-weakening app/block-todo went from error to warn. Give the change a reason in the config\'s rules["app/block-todo"].reason, or undo it.',
    'error rulebook/no-weakening app/block-todo no longer covers **/*.md. Give the change a reason in the config\'s rules["app/block-todo"].reason, or undo it.',
  ].map((line) => `1 ${line}`))
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'app/block-todo': { severity: 'warn', files: ['docs/**/*.md'], reason: 'notes keep TODO lists' }, 'app/block-git-stash': { reason: 'stash pop is how we resume' } } }\n")
  expect(rulebook(['check', '--skip=agentic', '--ci=base']).code).toBe(0)
})

test('check --ci fails on a rule that checks fewer roles than at the base commit, and passes one that checks more', () => {
  const git = (...args: string[]) => expect(Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project }).exitCode).toBe(0)
  const rule = (name: string, roles: string) => patternProject(name, `description: Never push.\ncommand: git push\n${roles}`)
  rule('block-all', '')
  rule('block-some', 'roles: [engineer, analyst]\n')
  rule('block-few', 'roles: [engineer]\n')
  git('add', '-A')
  git('commit', '-q', '-m', 'base')
  git('branch', 'base')
  rule('block-all', 'roles: [engineer]\n')
  rule('block-some', 'roles: [engineer]\n')
  rule('block-few', '')
  git('commit', '-q', '-am', 'weaken')
  const run = rulebook(['check', '--skip=agentic', '--ci=base'])
  expect(run.code).toBe(1)
  expect(run.stdout.split('\n').filter((line) => line.includes('rulebook/no-weakening')).map((line) => line.replace(/^.*no-weakening\s+/, '').replace(/\. Give.*/, ''))).toEqual(['app/block-all no longer checks every agent', 'app/block-some no longer checks analyst'])
})

test('recommended warns on a paragraph a Prompt repeats, in itself or from a CLAUDE.md every agent there already reads', () => {
  const paragraph = 'Run the whole test suite before you report a change as done, and paste the summary line it prints.'
  write(join(project, 'CLAUDE.md'), `# Facts\n\n${paragraph}\n`)
  write(join(project, 'rulebook.config.ts'), "export default { files: ['**/*.md'] }\n")
  const note = edit('Write', { file_path: join(project, 'docs', 'CLAUDE.md'), content: `${paragraph}\n\nShort line.\n\n${paragraph}\n` }).note ?? ''
  expect(note.split('\n').filter((line) => /^\s+\d+\s+warning/.test(line)).map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    '1 warning rulebook/duplicate-instructions This paragraph repeats CLAUDE.md:3, which every agent here already reads. Keep one of them.',
    '5 warning rulebook/duplicate-instructions This paragraph repeats line 1. Keep one of them.',
    '5 warning rulebook/duplicate-instructions This paragraph repeats CLAUDE.md:3, which every agent here already reads. Keep one of them.',
  ])
})

test('unchecked-claims, once a config turns it on, flags each absolute instruction outside code, quotes, and headings', () => {
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'rulebook/unchecked-claims': 'warn' } }\n")
  const note = edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '# Never mind\n\nNever run `git stash`.\nRun `never-ending` jobs.\nHe said "always".\nYou must commit.\n' }).note ?? ''
  expect(note.split('\n').filter((line) => /^\s+\d+\s+warning/.test(line)).map((line) => line.trim().split(/\s+/).slice(0, 3).join(' '))).toEqual(['3 warning rulebook/unchecked-claims', '6 warning rulebook/unchecked-claims'])
})

test('a Skill names paths of the project it runs in, and a link with a placeholder names no file, so neither warns', () => {
  write(join(project, 'docs', 'guide.md'), '# Guide\n')
  expect(edit('Write', { file_path: join(project, '.claude', 'skills', 'ship', 'SKILL.md'), content: 'Write `docs/release.md` first.\n' })).toEqual(NOTHING)
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Link each note as [name](topics/<topic>/<file>).\n' })).toEqual(NOTHING)
})

const UNPARSED_RULE = "export default {\n  description: 'Say it's done.',\n  files: ['**/*.txt'],\n  create: () => ({}),\n}\n"
const UNPARSED = "rules/block-x.ts\n  2  error  rulebook/syntax-errors  Expected \"}\" but found \"s\"\n     > description: 'Say it's done.',"

test('a rule file with a syntax error refuses the write and the commit at its line, and a check counts it', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  mkdirSync(join(project, 'rules'))
  const rule = join(project, 'rules', 'block-x.ts')
  expect(edit('Write', { file_path: rule, content: UNPARSED_RULE }).refuse).toBe(`Edit to rules/block-x.ts refused. Fix every error, then edit again.\n\n${UNPARSED.slice(UNPARSED.indexOf('\n') + 1)}`)
  expect(edit('Write', { file_path: rule, content: UNPARSED_RULE.replace("it's", 'it is') })).toEqual(NOTHING)
  write(rule, UNPARSED_RULE)
  const unloaded = `${rule}: Expected "}" but found "s" at ${rule}:2. The rule app/block-x checks nothing until it loads.`
  expect(rulebook(['check', 'rules/block-x.ts'])).toEqual({ code: 1, stdout: `${UNPARSED}\n\n${unloaded}\n\n1 error, 0 warnings in 1 file\n`, stderr: '' })
  git('add', 'rules/block-x.ts')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 1, stdout: `Commit refused. Fix every error, stage the fix, then commit again.\n\n${UNPARSED}\n\n${unloaded}\n\n1 error, 0 warnings in 1 file\n`, stderr: '' })
})

test('a project whose rule already has a syntax error commits its other files, and an edit may fix one of two errors', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  const rule = write(join(project, 'rules', 'block-x.ts'), `${UNPARSED_RULE}const later = 'it's'\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'CLAUDE.md'), 'Run it.\n')
  git('add', 'CLAUDE.md')
  expect(rulebook(['check', '--staged']).code).toBe(0)
  expect(edit('Edit', { file_path: rule, old_string: "Say it's done.", new_string: 'Say it is done.' }).refuse).toBeUndefined()
})

test("a rule names what it found in its message and its fix, and a name it gave no data stays as written", () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't leave sessions running.", message: 'These still run: {{ sessions }}. {{unknown}}', fix: 'end {{sessions}}', create: ({ sourceCode, report }) => { report({ node: sourceCode.ast, data: { sessions: 'one, two' } }); return {} } }\n`)
  expect(edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Run it.\n' }).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-x  These still run: one, two. {{unknown}}\n     > Run it.\n     fix: end one, two')
})
