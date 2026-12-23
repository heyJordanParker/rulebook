import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { footprintMegabytes } from './footprint.ts'
import { edit, home, lineRule, project, useProject, write } from './project.ts'

setDefaultTimeout(120_000)
useProject()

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
