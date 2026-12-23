import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { edit, project, useLinterProject, withLinters, write } from './linter-project.ts'

setDefaultTimeout(120_000)
useLinterProject()

test("Stylelint as a library gives each write the findings Stylelint's command line gives the same text, under extends, ignoreFiles, .stylelintignore, a nested config, a syntax error, and a disable comment", async () => {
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
  const commands = cases.map(([path, text]) => {
    const folder = path.startsWith('packages/a/') ? join(project, 'packages', 'a') : project
    return Bun.spawn([process.execPath, join(import.meta.dir, '..', 'node_modules', 'stylelint', 'bin', 'stylelint.mjs'), '--stdin-filename', join(project, path), '--formatter', 'json'], { cwd: folder, stdin: new Blob([text]), stdout: 'pipe', stderr: 'pipe', env: { ...process.env, BUN_BE_BUN: '1' } })
  })
  for (const [index, [path, text]] of cases.entries()) {
    const file = join(project, path)
    const command = commands[index] as (typeof commands)[number]
    const [stdout, stderr] = await Promise.all([new Response(command.stdout).text(), new Response(command.stderr).text()])
    const results = JSON.parse(stdout || stderr) as { warnings: { line: number; rule: string; severity: string }[] }[]
    const expected = results.flatMap(({ warnings }) => warnings.map(({ line, rule, severity }) => ({ line, rule: `stylelint/${rule}`, level: severity })))
    const found = edit('Write', { file_path: file, content: text }).findings.map(({ line, rule, level }) => ({ line, rule, level }))
    expect({ path, found: found.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)) }).toEqual({ path, found: expected.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)) })
  }
})
