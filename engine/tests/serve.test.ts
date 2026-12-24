import { expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ask, descendants, EM_DASH, EM_DASH_RULE, environment, home, NPM_RUN_RULE, project, rulebook, restartServer, server, useServer, write, written } from './served-project.ts'

setDefaultTimeout(120_000)
useServer()

test('a rule file edited on disk takes effect on the next request, and a new rulebook config on the walk does too', async () => {
  const rule = join(home, 'config', 'rulebook', 'rules', 'block-em-dashes.ts')
  const claudeMd = join(project, 'docs', 'CLAUDE.md')
  expect(await ask('call', written(claudeMd, `Run it ${EM_DASH} now.\n`))).toMatchObject({ answer: { findings: [{ rule: 'global/block-em-dashes', message: 'Split the sentence at the em dash.' }] } })
  write(rule, EM_DASH_RULE.replace('Split the sentence at the em dash.', 'Write two sentences.'))
  expect(await ask('call', written(claudeMd, `Run it ${EM_DASH} now.\n`))).toMatchObject({ answer: { findings: [{ rule: 'global/block-em-dashes', message: 'Write two sentences.' }] } })
  write(join(project, 'docs', 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'off' } }\n")
  expect(await ask('call', written(claudeMd, `Run it ${EM_DASH} now.\n`))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
})

test('a rule that fails to load is listed by one rules answer across every session and project, until a load finds it fixed, and is listed again when it breaks again', async () => {
  const other = join(home, 'other')
  mkdirSync(other)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: other })
  const rule = join(home, 'config', 'rulebook', 'rules', 'block-x.ts')
  const broken = `${rule}: a rule needs a description: the Rule in one line of plain words, such as "Don't write em dashes." The rule global/block-x checks nothing until it loads.`
  const failuresOf = async (cwd: string) => ((await ask('rules', { cwd })).answer as { failures: readonly string[] }).failures
  write(rule, 'export default { create: () => ({}) }\n')
  expect(await failuresOf(project)).toEqual([broken])
  expect(await failuresOf(project)).toEqual([])
  expect(await failuresOf(other)).toEqual([])
  write(join(project, 'CLAUDE.md'), 'A fact.\n')
  expect(await failuresOf(project)).toEqual([])
  write(rule, "export default { description: 'Write x.', create: () => ({}) }\n")
  expect(await failuresOf(project)).toEqual([])
  write(rule, 'export default { create: () => ({}) }\n')
  expect(await failuresOf(other)).toEqual([broken])
  expect(await failuresOf(project)).toEqual([])
  expect((rulebook(['inspect', 'rules'], '') as { failures: readonly string[] }).failures).toEqual([broken])
})

test('two projects with different configs, checked through one server, each get only their own rules', async () => {
  const other = join(home, 'other')
  mkdirSync(other)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: other })
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'global/block-hedging': 'off' } }\n")
  write(join(project, 'rules', 'block-npm-run.ts'), NPM_RUN_RULE)
  write(join(other, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'off' } }\n")
  const text = `It probably works.\nRun npm run ${EM_DASH} now.\n`
  const rulesOf = async (cwd: string) => ((await ask('call', written(join(cwd, 'CLAUDE.md'), text, cwd))).answer as { findings: { rule: string }[] }).findings.map(({ rule }) => rule)
  expect(await rulesOf(project)).toEqual(['app/block-npm-run', 'global/block-em-dashes'])
  expect(await rulesOf(other)).toEqual(['global/block-hedging'])
  expect(await rulesOf(project)).toEqual(['app/block-npm-run', 'global/block-em-dashes'])
})

test('an edited stylelint.config.mjs takes effect on the next request, though the server keeps Stylelint loaded', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['stylelint'] }\n")
  const config = write(join(project, 'stylelint.config.mjs'), "export default { rules: { 'color-no-invalid-hex': true } }\n")
  const css = written(join(project, 'src', 'app.css'), 'a {\n  color: #ggg;\n}\nb {}\n')
  const rulesOf = async () => ((await ask('call', css)).answer as { findings: { rule: string }[] }).findings.map(({ rule }) => rule)
  expect(await rulesOf()).toEqual(['stylelint/color-no-invalid-hex'])
  write(config, "export default { rules: { 'block-no-empty': true } }\n")
  expect(await rulesOf()).toEqual(['stylelint/block-no-empty'])
})

test('one tsc and one oxlint language server per project and a Biome started for each write answer, and an edited biome.json takes effect on the next write', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['tsc', 'biome', 'oxlint'] }\n")
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "strict": true } }\n')
  mkdirSync(join(project, 'node_modules'))
  symlinkSync(join(import.meta.dir, '..', 'node_modules', 'typescript'), join(project, 'node_modules', 'typescript'))
  const biome = write(join(project, 'biome.json'), '{ "formatter": { "indentStyle": "space" }, "linter": { "rules": { "suspicious": { "noDebugger": "error" } } } }\n')
  const app = (content: string) => written(join(project, 'src', 'app.ts'), content)
  const rulesOf = async (call: unknown) => ((await ask('call', call)).answer as { findings: { rule: string; line: number }[] }).findings.map(({ rule, line }) => `${line} ${rule}`)
  expect(await rulesOf(app('export const total: number = 2;\n'))).toEqual([])
  expect(await rulesOf(app('export const total: number = "two";\n'))).toEqual(['1 tsc/TS2322'])
  expect(await rulesOf(app('export function total(): number {\n  debugger;\n  return  2;\n}\n'))).toEqual(['2 biome/suspicious/noDebugger', '2 oxlint/no-debugger', '3 biome/format'])
  expect(await rulesOf(app('export const total: number = 2;\n'))).toEqual([])
  expect(descendants(server.pid).filter((command) => command.endsWith('--lsp --stdio'))).toHaveLength(1)
  write(biome, '{ "formatter": { "indentStyle": "tab" } }\n')
  expect(await rulesOf(app('export const total: number = 2;\n'))).toEqual([])
  expect(await rulesOf(app('export function total(): number {\n  return 2;\n}\n'))).toEqual(['2 biome/format'])
})

test('biome finds the same errors in a project and in its worktree, whichever is checked first, and no Biome stays running', async () => {
  const folders = [project, join(project, 'worktrees', 'next')]
  for (const folder of folders) {
    write(join(folder, 'rulebook.config.ts'), "export default { linters: ['biome'] }\n")
    write(join(folder, 'package.json'), '{ "devDependencies": { "vitest": "4.0.0" } }\n')
    write(join(folder, 'biome.json'), '{ "formatter": { "enabled": false }, "assist": { "enabled": false } }\n')
  }
  const rulesIn = async (folder: string) => ((await ask('call', written(join(folder, 'tests', 'total.test.ts'), "import { it } from 'vitest';\nit('adds', () => {});\nexport const total = 2;\n"))).answer as { findings: { rule: string; line: number }[] }).findings.map(({ rule, line }) => `${line} ${rule}`)
  for (const folder of [...folders, ...folders.toReversed()]) expect(await rulesIn(folder)).toEqual(['3 biome/suspicious/noExportsInTest'])
  expect(await Promise.all([...folders, ...folders].map(rulesIn))).toEqual(Array(4).fill(['3 biome/suspicious/noExportsInTest']))
  expect(descendants(server.pid).filter((command) => command.includes('biome'))).toEqual([])
})

test('a broken config fails the answer with its reason, and the fixed config answers on the next request', async () => {
  const config = write(join(project, 'rulebook.config.ts'), "export default { lint: true }\n")
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'A fact.\n'))).toEqual({ status: 500, answer: `${config}: "lint" is not a rulebook config key. The keys are extends, plugins, files, tests, timeout, existingErrors, rules, linters, programs, messages.` })
  write(config, 'export default {}\n')
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'A fact.\n'))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
})

test("an agentic rule of a session on a profile runs claude with the profile's CLAUDE_CONFIG_DIR, and one of a session without a profile runs it without one", async () => {
  const profile = join(home, '.claude', 'profiles', 'copywriter')
  const seen = join(home, 'claude-config-dirs')
  const claude = write(join(home, 'bin', 'claude'), `#!/bin/sh\nprintf '%s\\n' "\${CLAUDE_CONFIG_DIR:-none}" >> '${seen}'\ncat > /dev/null\necho '{"type":"result","is_error":false,"structured_output":{"findings":[]}}'\n`)
  Bun.spawnSync(['chmod', '755', claude])
  write(join(home, 'config', 'rulebook', 'rules', 'require-true-facts.md'), "---\ndescription: Don't state a Fact the code contradicts.\n---\n\nReport each Fact the code contradicts.\n")
  environment.PATH = `${dirname(claude)}:${environment.PATH}`
  const edit = written(join(project, 'CLAUDE.md'), 'A fact.\n')
  const onProfile = await fetch('http://localhost/call', { unix: server.socket, method: 'POST', body: JSON.stringify({ input: edit, environment: { ...environment, CLAUDE_CONFIG_DIR: profile } }) })
  expect(await onProfile.json()).toEqual({ failures: [], findings: [] })
  expect(await ask('call', edit)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect((await Bun.file(seen).text()).trim().split('\n')).toEqual([profile, 'none'])
})


test('edits to an existing file list the project files once per worker, and a CLAUDE.md that a checked write creates brings its imports in', async () => {
  const log = join(home, 'git-calls')
  const git = write(join(home, 'bin', 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${Bun.which('git')}' "$@"\n`)
  Bun.spawnSync(['chmod', '755', git])
  environment.PATH = `${dirname(git)}:${environment.PATH}`
  await restartServer()
  const notes = write(join(project, 'docs', 'notes.md'), 'A note.\n')
  const edited = { tool_name: 'Edit', tool_input: { file_path: notes, old_string: 'A note.', new_string: `A note ${EM_DASH} edited.` }, cwd: project }
  expect(await ask('call', edited)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect(await ask('call', edited)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect((await Bun.file(log).text()).trim().split('\n').filter((call) => call.startsWith('ls-files'))).toHaveLength(1)

  expect(await ask('call', written(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n'))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  write(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n')
  expect(await ask('call', edited)).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('Edit to docs/notes.md refused.') } })
})

test("a CLAUDE.md that a checked write creates brings its imports in, even when another session's check runs before the write lands", async () => {
  const notes = write(join(project, 'docs', 'notes.md'), 'A note.\n')
  const edited = { tool_name: 'Edit', tool_input: { file_path: notes, old_string: 'A note.', new_string: `A note ${EM_DASH} edited.` }, cwd: project }
  expect(await ask('call', written(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n'))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect(await ask('call', edited)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  write(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n')
  expect(await ask('call', edited)).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('Edit to docs/notes.md refused.') } })
})

test('a config that fails on a missing plugin folder, a missing extends file, or an extends file that does not parse answers on the next request once that path is fixed', async () => {
  const npmRunRule = NPM_RUN_RULE
  const extending = "export default { extends: ['./shared.config.ts'] }\n"
  const cases = [
    { name: 'plugin', config: "export default { plugins: { app: './rules' } }\n", broken: undefined, fixed: ['rules/block-npm-run.ts', npmRunRule], rules: ['app/block-npm-run', 'global/block-em-dashes'] },
    { name: 'extends', config: extending, broken: undefined, fixed: ['shared.config.ts', 'export default {}\n'], rules: ['global/block-em-dashes'] },
    { name: 'parse', config: extending, broken: ['shared.config.ts', 'export default {\n'], fixed: ['shared.config.ts', 'export default {}\n'], rules: ['global/block-em-dashes'] },
  ] as const
  for (const { name, config, broken, fixed, rules } of cases) {
    const folder = join(home, name)
    mkdirSync(folder)
    Bun.spawnSync(['git', 'init', '-q'], { cwd: folder })
    write(join(folder, 'rulebook.config.ts'), config)
    if (broken !== undefined) write(join(folder, broken[0]), broken[1])
    const edit = written(join(folder, 'CLAUDE.md'), `Run npm run ${EM_DASH} now.\n`, folder)
    expect({ name, status: (await ask('call', edit)).status }).toEqual({ name, status: 500 })
    write(join(folder, fixed[0]), fixed[1])
    const { status, answer } = await ask('call', edit)
    expect({ name, status, rules: (answer as { findings?: { rule: string }[] }).findings?.map(({ rule }) => rule) }).toEqual({ name, status: 200, rules: [...rules] })
  }
})

test('a question that sends no environment fails, and never runs in the environment of the server', async () => {
  const response = await fetch('http://localhost/call', { unix: server.socket, method: 'POST', body: JSON.stringify({ input: written(join(project, 'CLAUDE.md'), 'A fact.\n') }) })
  expect({ status: response.status, text: await response.text() }).toEqual({ status: 500, text: 'The rulebook server reads {"input", "environment"}.' })
})
