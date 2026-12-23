import { dlopen, ptr } from 'bun:ffi'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { edit, home, lineRule, project, server, useProject, write } from './project.ts'

setDefaultTimeout(120_000)
useProject()

function footprintMegabytes(): number {
  const { symbols } = dlopen('/usr/lib/libproc.dylib', { proc_pid_rusage: { args: ['i32', 'i32', 'ptr'], returns: 'i32' } })
  const usage = new BigUint64Array(12)
  expect(symbols.proc_pid_rusage(server.pid, 0, ptr(usage))).toBe(0)
  return Number(usage[9]) / 1024 ** 2
}

test.if(process.platform === 'darwin')('the rulebook server frees each worker it replaces: 30 rule file edits, each followed by a request and a worker replacement, add under 100 MB to its physical footprint', async () => {
  const rule = join(home, 'config', 'rulebook', 'rules', 'block-now.ts')
  let settled = 0
  for (let number = 1; number <= 40; number += 1) {
    write(rule, lineRule(`Drop the word, edit ${number}.`, 'now'))
    expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Run it now.\n' })).toMatchObject({ findings: [{ message: `Drop the word, edit ${number}.` }] })
    if (number === 10) settled = footprintMegabytes()
  }
  const later = footprintMegabytes()
  console.log(`physical footprint of the rulebook server: ${Math.round(settled)} MB after edit 10, ${Math.round(later)} MB after edit 40`)
  expect(later - settled).toBeLessThan(100)
})

test.if(process.platform === 'darwin')('the rulebook server frees the syntax trees of the files it checks: 30 writes of a 100 KB TypeScript file keep its physical footprint under 200 MB', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-any.ts'), "export default { description: 'Type it.', files: ['**/*.ts'], create: (context) => ({ predefined_type: (node) => { if (node.text() === 'any') context.report({ node }) } }) }\n")
  const code = 'export function sum(values: readonly number[]): number {\n  return values.reduce((total, value) => total + value, 0)\n}\n'.repeat(1_000)
  let highest = 0
  for (let number = 1; number <= 30; number += 1) {
    expect(await edit('Write', { file_path: join(project, 'src', 'sum.ts'), content: `${code}// ${number}\n` })).toMatchObject({ failures: [], findings: [] })
    highest = Math.max(highest, footprintMegabytes())
  }
  console.log(`highest physical footprint of the rulebook server over 30 writes: ${Math.round(highest)} MB`)
  expect(highest).toBeLessThan(200)
})
