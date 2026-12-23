import { expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { edit, existingLineLands, home, NO_LINTERS_PATH, OWN_OXLINT, project, rulebook, useLinterProject, withLinters, write } from './linter-project.ts'

setDefaultTimeout(120_000)
useLinterProject()

test('a project with .oxlintrc.json and no rulebook config runs no linter on a write that breaks an oxlint rule', () => {
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' })).toEqual({ failures: [], findings: [] })
})

test("linters: ['oxlint'] refuses a write with rulebook's own oxlint when the project has none installed", () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' }, NO_LINTERS_PATH)
  expect(answer.refuse).toStartWith('Edit to src/app.ts refused. Fix every error, then edit again.\n\n  2  error  oxlint/no-unused-vars  Variable \'unused\' is declared but never used.')
  expect(answer.refuse).toContain('> const unused = 1')
})

test("linters: ['oxlint'] runs the project's own oxlint when its node_modules holds one", () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const ran = join(home, 'project-oxlint-ran')
  write(join(project, 'node_modules', 'oxlint', 'bin', 'oxlint'), `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(ran)}, '')\nawait import(${JSON.stringify(OWN_OXLINT)})\n`)
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' })
  expect(answer.refuse).toContain('2  error  oxlint/no-unused-vars')
  expect(existsSync(ran)).toBe(true)
})

test('oxlint lets a write land with a warning when the violation was already in the file', () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const file = write(join(project, 'src', 'app.ts'), 'export function total(): number {\n  const unused = 1\n  return 2\n}\n')
  existingLineLands(file, 'return 2', 'return 3', 'oxlint/no-unused-vars')
})

test('oxlint names its plugin rules the way .oxlintrc.json does', () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "plugins": ["typescript"], "rules": { "typescript/no-explicit-any": "error" } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const total = (value: any): number => value\n' })
  expect(answer.findings).toContainEqual(expect.objectContaining({ rule: 'oxlint/typescript/no-explicit-any', line: 1, level: 'error' }))
})

test("oxlint reads an oxlint.config.ts and runs its JS plugin's rules on a write's pending text and in a full run", () => {
  withLinters('oxlint')
  write(join(project, 'oxlint.config.ts'), "export default { jsPlugins: ['./plugin.ts'], rules: { 'demo/no-foo': 'error' } }\n")
  write(join(project, 'plugin.ts'), "export default { meta: { name: 'demo' }, rules: { 'no-foo': { create: (context) => ({ Identifier: (node) => node.name === 'foo' && context.report({ node, message: 'Name it something other than foo.' }) }) } } }\n")
  const file = write(join(project, 'src', 'app.ts'), 'export const total = 2\n')
  expect(edit('Edit', { file_path: file, old_string: 'export const total = 2', new_string: 'export const total = 2\nexport const foo = 1' }).findings).toEqual([expect.objectContaining({ rule: 'oxlint/demo/no-foo', line: 2, level: 'error' })])
  write(file, 'export const total = 2\nexport const foo = 1\n')
  expect(rulebook(['check']).stdout).toBe('src/app.ts\n  2  error  oxlint/demo/no-foo  Name it something other than foo.\n     > export const foo = 1\n\n1 error, 0 warnings in 1 file\n')
})

test("linters: ['oxlint'] with no .oxlintrc.json runs oxlint's default rules on a write", () => {
  withLinters('oxlint')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  debugger\n  return 2\n}\n' })
  expect(answer.failures).toEqual([])
  expect(answer.findings).toEqual([expect.objectContaining({ rule: 'oxlint/no-debugger', line: 2, level: 'warning' })])
})

test("stylelint and oxlint flag a disable comment that disables nothing when their configs ask for it, on a write and in a full run", () => {
  withLinters('stylelint', 'oxlint')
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
  expect({ written, run: run.stdout }).toEqual({ written: expect.arrayContaining([expect.stringMatching(/^error stylelint\//), expect.stringMatching(/^error oxlint\//)]), run: expect.stringContaining('2 errors') })
})
