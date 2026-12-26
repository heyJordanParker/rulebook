import { expect, test } from 'bun:test'
import { chmodSync } from 'node:fs'
import { join } from 'node:path'
import { edit, home, project, useLinterProject, write } from './linter-project.ts'
import { BUN } from './project.ts'
import { within } from '../src/program.ts'

useLinterProject()

const FOUND = JSON.stringify({ comments: [{ file: '-', line: 2, endLine: 2, column: 6, endColumn: 8, level: 'warning', code: 2086, message: 'Double quote to prevent globbing and word splitting.' }] })

const HANGS_WITH_THREADS = `const url = URL.createObjectURL(new Blob(['setInterval(() => {}, 1e9)'])); for (let i = 0; i < 4; i++) new Worker(url); await new Promise(() => {})`

function working(milliseconds: number): string {
  return `'${BUN}' -e 'const used = () => { const { user, system } = process.cpuUsage(); return user + system }; while (used() < ${milliseconds * 1000});'`
}

function program(name: string, script: string): void {
  chmodSync(write(join(home, 'bin', name), `#!/bin/sh\n${script}\n`), 0o755)
}

// Every program queues for a processor, as on a busy computer, so ps shows each as ready to run. The linter gets its turn at the third look, and reads the file this names.
function queuedUntilThirdLook(): string {
  const [looks, turn] = [write(join(home, 'looks'), ''), join(home, 'turn')]
  Bun.spawnSync(['mkfifo', turn])
  program('ps', `/bin/ps "$@" | awk '{ $3 = "R"; print }'
echo look >> '${looks}'
if [ "$(wc -l < '${looks}')" -eq 3 ]; then echo go > '${turn}'; fi`)
  return turn
}

function writeA(extension: string, content: string) {
  return edit('Write', { file_path: join(project, `a.${extension}`), content }, `${join(home, 'bin')}:${process.env.PATH}`)
}

// Writes a.sh with a shellcheck that runs the script.
function writeWith(script: string, timeout = 300) {
  write(join(project, 'rulebook.config.ts'), `export default { linters: ['shellcheck'], timeout: ${timeout} }\n`)
  program('shellcheck', `cat > /dev/null\n${script}`)
  return writeA('sh', '#!/bin/sh\necho $1\n')
}

// Writes a.css with a Stylelint plugin that runs the script and then flags line 1.
function writeStyleWith(script: string) {
  write(join(project, 'rulebook.config.ts'), `export default { linters: ['stylelint'], timeout: 300 }\n`)
  write(join(project, 'plugin.mjs'), `import { readFile } from 'node:fs/promises'
const rule = () => async (root, result) => { ${script}; result.warn('Flagged.', { node: root, line: 1, rule: 'app/slow', severity: 'error' }) }
export default { ruleName: 'app/slow', rule: Object.assign(rule, { ruleName: 'app/slow', messages: {} }) }\n`)
  write(join(project, 'stylelint.config.mjs'), `export default { plugins: ['./plugin.mjs'], rules: { 'app/slow': true } }\n`)
  return writeA('css', 'a {\n  color: red;\n}\n')
}

test('a linter that queues for a processor past its timeout gives its findings', () => {
  const { failures, findings } = writeWith(`cat '${queuedUntilThirdLook()}' > /dev/null\necho '${FOUND}'`)
  expect(failures).toEqual([])
  expect(findings).toEqual([expect.objectContaining({ line: 2, rule: 'shellcheck/SC2086' })])
})

test('a linter whose child works for longer than its timeout is stopped', () => {
  expect(writeWith(`${working(2500)}\necho '${FOUND}'`, 500)).toMatchObject({ findings: [], failures: [expect.stringContaining('it ran past 500 ms')] })
})

test('a linter that hangs is stopped, with one thread or several', () => {
  for (const hang of ['exec sleep 600', `exec '${BUN}' -e "${HANGS_WITH_THREADS}"`]) {
    expect(writeWith(hang)).toMatchObject({ findings: [], failures: [expect.stringContaining('it ran past 300 ms')] })
  }
})

test('Stylelint gives its findings when it queues for a processor past its timeout', () => {
  const { failures, findings } = writeStyleWith(`await readFile(${JSON.stringify(queuedUntilThirdLook())})`)
  expect(failures).toEqual([])
  expect(findings).toEqual([expect.objectContaining({ line: 1, rule: 'stylelint/app/slow' })])
})

test('a Stylelint plugin that never answers is stopped', () => {
  expect(writeStyleWith('await new Promise(() => {})')).toMatchObject({ findings: [], failures: [expect.stringContaining('it ran past 300 ms')] })
})

test('a linter that is ready to run at every look and does no work is stopped at the last limit', async () => {
  const stopped: string[] = []
  const hang = within(new Promise(() => {}), 10, async () => ({ worked: 0, isBusy: true }), async () => stopped.push('stopped'), 50)
  await expect(hang).rejects.toThrow('it ran past 10 ms')
  expect(stopped).toEqual(['stopped'])
})
