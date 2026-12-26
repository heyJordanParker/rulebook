import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { footprintMegabytes } from './footprint.ts'
import { edit, home, project, useProject, write } from './project.ts'

setDefaultTimeout(600_000)
useProject()

test.if(process.platform === 'darwin')('the rulebook server frees the syntax trees of the files it checks: 30 writes of a 100 KB TypeScript file keep its physical footprint under 300 MB', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-any.ts'), "export default { description: 'Type it.', files: ['**/*.ts'], create: (context) => ({ predefined_type: (node) => { if (node.text() === 'any') context.report({ node }) } }) }\n")
  const code = 'a;b;c;d;e;f;g;h;\n'.repeat(6_000)
  let highest = 0
  for (let round = 1; round <= 30; round += 1) {
    expect(await edit('Write', { file_path: join(project, 'src', 'sum.ts'), content: `${code}// ${round}\n` })).toMatchObject({ failures: [], findings: [] })
    highest = Math.max(highest, footprintMegabytes())
  }
  console.log(`highest physical footprint of the rulebook server over 30 writes: ${Math.round(highest)} MB`)
  expect(highest).toBeLessThan(300)
})
