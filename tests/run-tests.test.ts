import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { limitTests } from '../engine/tests/limit.js'

limitTests()

const script = join(import.meta.dir, '../scripts/run-tests.ts')

/** Runs test files with a limit of 3 seconds, then of 8. */
async function runFiles(files: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), 'run-tests-'))
  try {
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(join(folder, `${name}.test.ts`), `import { existsSync, writeFileSync } from 'node:fs'\nimport { expect, test } from 'bun:test'\n${body}`)
    }
    const code = `import { runTests } from ${JSON.stringify(script)}; process.exit((await runTests(${JSON.stringify(folder)}, [], { first: 3, second: 8 })) ? 0 : 1)`
    const ran = Bun.spawn([process.execPath, '-e', code], { stdout: 'pipe', stderr: 'pipe' })
    const [stdout, stderr, exit] = await Promise.all([new Response(ran.stdout).text(), new Response(ran.stderr).text(), ran.exited])
    return { exit, output: stdout + stderr }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** A test that sleeps for the first number of milliseconds in its first run, and for the second in the next. */
const sleeper = (name: string, first: number, then: number) => `test('${name}', async () => {
  const again = existsSync('${name}')
  writeFileSync('${name}', '')
  await Bun.sleep(again ? ${then} : ${first})
})`

test.concurrent('a correct test the first limit stopped passes with the second', async () => {
  expect((await runFiles({ slow: `test('a slow (one) > "two"', () => Bun.sleep(4500))` })).exit).toBe(0)
})

test.concurrent('a test that hangs once and then passes fast fails, and is named', async () => {
  const { exit, output } = await runFiles({ sometimes: sleeper('waits sometimes', 60_000, 0) })
  expect(exit).toBe(1)
  expect(output).toContain('(fail) waits sometimes\n  sometimes.test.ts was stopped after 3 seconds and then passed much faster')
})

test.concurrent('a stopped test that passes fast is correct when the other tests sped up as much', async () => {
  expect((await runFiles({ other: sleeper('other', 1500, 50), stopped: sleeper('stopped', 60_000, 1500) })).exit).toBe(0)
})

test.concurrent('a test that hangs each time fails', async () => {
  expect((await runFiles({ hangs: sleeper('hangs', 60_000, 60_000) })).exit).toBe(1)
})

test.concurrent('no test runs again when one failed for another reason', async () => {
  const { exit, output } = await runFiles({ hangs: sleeper('hangs', 60_000, 0), wrong: `test('is wrong', () => expect(existsSync('hangs')).toBe('wrong'))` })
  expect(exit).toBe(1)
  expect(output).not.toContain('runs once more')
})
