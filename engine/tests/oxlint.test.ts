import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { edit, existingLineLands, NO_LINTERS_PATH, project, rulebook, useLinterProject, withLinters, write } from './linter-project.ts'

setDefaultTimeout(600_000)
useLinterProject()

test('a project with .oxlintrc.json and no rulebook config runs no linter on a write that breaks an oxlint rule', () => {
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' })).toEqual({ failures: [], findings: [] })
})

test("linters: ['bun'] refuses a write with an oxlint config and nothing installed", () => {
  withLinters('bun')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' }, NO_LINTERS_PATH)
  expect(answer.refuse).toStartWith('Edit to src/app.ts refused. Fix every error, then edit again.\n\n  2  error  bun/no-unused-vars  Variable \'unused\' is declared but never used.')
  expect(answer.refuse).toContain('> const unused = 1')
})

test('oxlint lets a write land with a warning when the violation was already in the file', () => {
  withLinters('bun')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const file = write(join(project, 'src', 'app.ts'), 'export function total(): number {\n  const unused = 1\n  return 2\n}\n')
  existingLineLands(file, 'return 2', 'return 3', 'bun/no-unused-vars')
})

test('oxlint names its plugin rules the way .oxlintrc.json does', () => {
  withLinters('bun')
  write(join(project, '.oxlintrc.json'), '{ "plugins": ["typescript"], "rules": { "typescript/no-explicit-any": "error" } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const total = (value: any): number => value\n' })
  expect(answer.findings).toContainEqual(expect.objectContaining({ rule: 'bun/typescript/no-explicit-any', line: 1, level: 'error' }))
})

test("oxlint reads an oxlint.config.ts and runs its JS plugin's rules on a write's pending text and in a full run", () => {
  withLinters('bun')
  write(join(project, 'oxlint.config.ts'), "export default { jsPlugins: ['./plugin.ts'], rules: { 'demo/no-foo': 'error' } }\n")
  write(join(project, 'plugin.ts'), "export default { meta: { name: 'demo' }, rules: { 'no-foo': { create: (context) => ({ Identifier: (node) => node.name === 'foo' && context.report({ node, message: 'Name it something other than foo.' }) }) } } }\n")
  const file = write(join(project, 'src', 'app.ts'), 'export const total = 2\n')
  expect(edit('Edit', { file_path: file, old_string: 'export const total = 2', new_string: 'export const total = 2\nexport const foo = 1' }).findings).toEqual([expect.objectContaining({ rule: 'bun/demo/no-foo', line: 2, level: 'error' })])
  write(file, 'export const total = 2\nexport const foo = 1\n')
  expect(rulebook(['check']).stdout).toBe('src/app.ts\n  2  error  bun/demo/no-foo  Name it something other than foo.\n     > export const foo = 1\n\n1 error, 0 warnings in 1 file\n')
})

test("linters: ['bun'] with no config runs Bun's default rules on a write", () => {
  withLinters('bun')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  debugger\n  return 2\n}\n' })
  expect(answer.failures).toEqual([])
  expect(answer.findings).toEqual([expect.objectContaining({ rule: 'bun/no-debugger', line: 2, level: 'error' })])
})

test("stylelint and bun flag a disable comment that disables nothing when their configs ask for it, on a write and in a full run", () => {
  withLinters('stylelint', 'bun')
  write(join(project, 'stylelint.config.mjs'), "export default { reportNeedlessDisables: true, rules: { 'color-no-invalid-hex': true } }\n")
  write(join(project, '.oxlintrc.json'), '{ "options": { "reportUnusedDisableDirectives": "error" }, "rules": { "no-debugger": "error" } }\n')
  const css = join(project, 'src', 'app.css')
  const ts = join(project, 'src', 'app.ts')
  const cssText = '/* stylelint-disable-next-line color-no-invalid-hex */\na {\n  color: #fff;\n}\n'
  const tsText = '// oxlint-disable-next-line no-debugger\nexport const total = 1\n'
  const rules = (path: string, content: string) => edit('Write', { file_path: path, content }).findings.map(({ rule, level }) => `${level} ${rule}`)
  const written = [...rules(css, cssText), ...rules(ts, tsText)]
  write(css, cssText)
  write(ts, tsText)
  const run = rulebook(['check'])
  expect({ written, run: run.stdout }).toEqual({ written: expect.arrayContaining([expect.stringMatching(/^error stylelint\//), expect.stringMatching(/^error bun\//)]), run: expect.stringContaining('2 errors') })
})
