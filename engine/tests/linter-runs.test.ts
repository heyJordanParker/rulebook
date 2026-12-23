import { expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync, readdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { edit, OWN_TSC, project, rulebook, useLinterProject, withLinters, write } from './linter-project.ts'

setDefaultTimeout(120_000)
useLinterProject()

test("Stylelint as a library gives each write the findings Stylelint's command line gives the same text, under extends, ignoreFiles, .stylelintignore, a nested config, a syntax error, and a disable comment", () => {
  withLinters('stylelint')
  write(join(project, 'stylelint.config.mjs'), "export default { extends: ['./base.mjs'], ignoreFiles: ['vendor/**'], rules: { 'color-no-invalid-hex': true } }\n")
  write(join(project, 'base.mjs'), "export default { rules: { 'block-no-empty': true } }\n")
  write(join(project, '.stylelintignore'), 'ignored.css\n')
  write(join(project, 'packages', 'a', '.stylelintrc.json'), '{ "rules": { "color-no-invalid-hex": null, "block-no-empty": [true, { "severity": "warning" }] } }\n')
  const broken = 'a {\n  color: #ggg;\n}\nb {}\n'
  const cases = [
    ['src/app.css', broken],
    ['ignored.css', broken],
    ['vendor/lib.css', broken],
    ['packages/a/x.css', broken],
    ['src/unclosed.css', 'a {\n  color: red\n'],
    ['src/disabled.css', '/* stylelint-disable color-no-invalid-hex */\na {\n  color: #ggg;\n}\n'],
  ] as const
  for (const [path, text] of cases) {
    const file = join(project, path)
    const folder = path.startsWith('packages/a/') ? join(project, 'packages', 'a') : project
    const command = Bun.spawnSync([process.execPath, join(import.meta.dir, '..', 'node_modules', 'stylelint', 'bin', 'stylelint.mjs'), '--stdin-filename', file, '--formatter', 'json'], { cwd: folder, stdin: new Blob([text]), env: { ...process.env, BUN_BE_BUN: '1' } })
    const results = JSON.parse(command.stdout.toString() || command.stderr.toString()) as { warnings: { line: number; rule: string; severity: string }[] }[]
    const expected = results.flatMap(({ warnings }) => warnings.map(({ line, rule, severity }) => ({ line, rule: `stylelint/${rule}`, level: severity })))
    const found = edit('Write', { file_path: file, content: text }).findings.map(({ line, rule, level }) => ({ line, rule, level }))
    expect({ path, found: found.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)) }).toEqual({ path, found: expected.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)) })
  }
})

test("pint flags a write's pending text with each fixer it would apply, at the first line it would change, writes nothing into the project folder, and leaves a file its exclude leaves out", () => {
  withLinters('pint')
  write(join(project, 'pint.json'), '{ "preset": "psr12", "exclude": ["legacy"] }\n')
  const composerBin = Bun.spawnSync(['composer', 'global', 'config', 'bin-dir', '--absolute']).stdout.toString().trim()
  mkdirSync(join(project, 'vendor', 'bin'), { recursive: true })
  symlinkSync(join(composerBin, 'pint'), join(project, 'vendor', 'bin', 'pint'))
  const before = readdirSync(project, { recursive: true }).sort()
  const file = join(project, 'src', 'Total.php')
  const text = '<?php\n\nfunction total(): int\n{\n    if(true){ return 1; }\n    return 2;\n}\n'
  const answer = edit('Write', { file_path: file, content: text })
  expect(answer.findings.map(({ rule, line, level }) => ({ rule, line, level }))).toEqual([
    { rule: 'pint/braces_position', line: 5, level: 'error' },
    { rule: 'pint/single_space_around_construct', line: 5, level: 'error' },
    { rule: 'pint/statement_indentation', line: 5, level: 'error' },
  ])
  expect(readdirSync(project, { recursive: true }).sort()).toEqual(before)
  expect(edit('Write', { file_path: join(project, 'legacy', 'Total.php'), content: text })).toEqual({ failures: [], findings: [] })
  expect(edit('Write', { file_path: file, content: '<?php\n\nfunction total( {\n' }).findings).toEqual([expect.objectContaining({ rule: 'pint/error', line: 3, level: 'error' })])
  write(file, text)
  expect(rulebook(['check']).stdout).toBe([
    'src/Total.php',
    ...['braces_position', 'single_space_around_construct', 'statement_indentation'].flatMap((fixer) => [
      `  5  error  ${`pint/${fixer}`.padEnd(34)}  The file breaks Pint's ${fixer}, and Pint's first change is on this line. Run pint on the file to fix it.`,
      '     > if(true){ return 1; }',
    ]),
    '',
    '3 errors, 0 warnings in 1 file',
    '',
  ].join('\n'))
})

test('a full run runs each listed linter once over its project and lists its findings', () => {
  withLinters('oxlint', 'ruff')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  write(join(project, 'src', 'app.ts'), 'export function total(): number {\n  const unused = 1\n  return 2\n}\n')
  write(join(project, 'ruff.toml'), '')
  write(join(project, 'tools', 'report.py'), 'def total():\n    unused = 1\n    return 2\n')
  const run = rulebook(['check'])
  expect(run.stdout).toContain("src/app.ts\n  2  error  oxlint/no-unused-vars  Variable 'unused' is declared but never used.")
  expect(run.stdout).toContain('tools/report.py\n  2  error  ruff/F841  Local variable `unused` is assigned to but never used')
  expect(run.stdout).toEndWith('2 errors, 0 warnings in 2 files\n')
  expect(run.code).toBe(1)
  expect(readdirSync(join(project, 'src'))).toEqual(['app.ts'])
})

test("a full run gives every file the findings an edit gives it, under its own nearest rulebook config: a file outside every linter config folder gets the linter's defaults, and a package whose config lists no linter gets none", () => {
  withLinters('oxlint')
  write(join(project, 'packages', 'a', '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const unused = 'export function total(): number {\n  const unused = 1\n  return 2\n}\n'
  const debug = 'export function total(): number {\n  debugger\n  return 2\n}\n'
  write(join(project, 'packages', 'b', 'rulebook.config.ts'), 'export default {}\n')
  expect(edit('Write', { file_path: join(project, 'packages', 'a', 'app.ts'), content: unused }).findings).toEqual([expect.objectContaining({ rule: 'oxlint/no-unused-vars', line: 2, level: 'error' })])
  expect(edit('Write', { file_path: join(project, 'tools', 'debug.ts'), content: debug }).findings).toEqual([expect.objectContaining({ rule: 'oxlint/no-debugger', line: 2, level: 'warning' })])
  expect(edit('Write', { file_path: join(project, 'packages', 'b', 'debug.ts'), content: debug })).toEqual({ failures: [], findings: [] })
  write(join(project, 'packages', 'a', 'app.ts'), unused)
  write(join(project, 'tools', 'debug.ts'), debug)
  write(join(project, 'packages', 'b', 'debug.ts'), debug)
  const run = rulebook(['check'])
  expect(run.stdout).toBe([
    'packages/a/app.ts',
    "  2  error  oxlint/no-unused-vars  Variable 'unused' is declared but never used. Unused variables should start with a '_'. help: Consider removing this declaration.",
    '     > const unused = 1',
    '',
    'tools/debug.ts',
    '  2  warning  oxlint/no-debugger  `debugger` statement is not allowed help: Remove the debugger statement',
    '     > debugger',
    '',
    '1 error, 1 warning in 2 files',
    '',
  ].join('\n'))
})

test("tsc refuses a write that breaks a type against the project's other files, and a full run of the nearest tsconfig.json's program gives the same finding", () => {
  withLinters('tsc')
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "strict": true } }\n')
  write(join(project, 'node_modules', 'typescript', 'bin', 'tsc'), `await import(${JSON.stringify(OWN_TSC)})\n`)
  write(join(project, 'src', 'price.ts'), "export const price = 'two'\n")
  const file = join(project, 'src', 'app.ts')
  const text = "import { price } from './price'\n\nexport const total: number = price\n"
  expect(edit('Write', { file_path: file, content: text }).refuse).toBe("Edit to src/app.ts refused. Fix every error, then edit again.\n\n  3  error  tsc/TS2322  Type 'string' is not assignable to type 'number'.\n     > export const total: number = price")
  write(file, text)
  expect(rulebook(['check']).stdout).toBe("src/app.ts\n  3  error  tsc/TS2322  Type 'string' is not assignable to type 'number'.\n     > export const total: number = price\n\n1 error, 0 warnings in 1 file\n")
})
