import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { footprintMegabytes } from './footprint.ts'
import { edit, home, project, useProject, write } from './project.ts'

setDefaultTimeout(120_000)
useProject()

test.if(process.platform === 'darwin')('the rulebook server frees the syntax trees of the files it checks: 40 writes of a 100 KB TypeScript file keep its physical footprint under 220 MB', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-any.ts'), "export default { description: 'Type it.', files: ['**/*.ts'], create: (context) => ({ predefined_type: (node) => { if (node.text() === 'any') context.report({ node }) } }) }\n")
  const code = 'export function sum(values: readonly number[]): number {\n  return values.reduce((total, value) => total + value, 0)\n}\n'.repeat(1_000)
  let highest = 0
  for (let round = 1; round <= 10; round += 1) {
    const answers = await Promise.all([1, 2, 3, 4].map((number) => edit('Write', { file_path: join(project, 'src', `sum-${number}.ts`), content: `${code}// ${round}\n` })))
    for (const answer of answers) expect(answer).toMatchObject({ failures: [], findings: [] })
    highest = Math.max(highest, footprintMegabytes())
  }
  console.log(`highest physical footprint of the rulebook server over 40 writes: ${Math.round(highest)} MB`)
  expect(highest).toBeLessThan(220)
})
