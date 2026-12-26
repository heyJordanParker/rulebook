// Runs the tests of the files it is given, or of every file, with one short limit for each test.
// A test the limit stopped runs once more with a longer one, because a busy computer also stops a correct test.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export type Limits = { first: number; second: number }
type Test = { file: string; name: string; seconds: number; failure: string | undefined }
type Run = { passed: boolean; tests: Test[] }

const LIMITS: Limits = { first: 60, second: 120 }
const COMPARED = 5

const ENTITIES: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', quot: '"' }
const unescape = (text: string) =>
  text.replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) => (code ? String.fromCodePoint(Number(code)) : (ENTITIES[name] ?? all)))

function readReport(xml: string): Test[] {
  return [...xml.matchAll(/<testcase name="([^"]*)" classname="([^"]*)" time="([^"]*)" file="([^"]*)"[^>]*?(?:\/>|>\s*(?:<failure type="([^"]*)")?)/g)]
    .map(([, name = '', group = '', seconds, file = '', failure]) => ({
      file: unescape(file),
      name: unescape(group === '' ? name : `${group.replaceAll(' &gt; ', ' ')} ${name}`),
      seconds: Number(seconds),
      failure,
    }))
}

async function run(folder: string, limit: number, args: string[]): Promise<Run> {
  // Bun lists every folder above a file it loads, and agents leave 200,000 entries in a Mac's own temporary folder.
  const home = mkdtempSync('/tmp/run-tests-')
  const report = join(home, 'report.xml')
  try {
    const command = [process.execPath, 'test', '--parallel', `--timeout=${limit * 1000}`, '--reporter=junit', `--reporter-outfile=${report}`, ...args]
    const exit = await Bun.spawn(command, { cwd: folder, env: { ...process.env, TMPDIR: home, TEST_LIMIT_SECONDS: String(limit) }, stdio: ['ignore', 'inherit', 'inherit'] }).exited
    return { passed: exit === 0, tests: readReport(readFileSync(report, 'utf8')) }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

const isSame = (one: Test) => (other: Test) => one.file === other.file && one.name === other.name
const median = (numbers: number[]) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 1

export async function runTests(folder: string, files: string[], limits = LIMITS): Promise<boolean> {
  const first = await run(folder, limits.first, files)
  const failed = first.tests.filter(test => test.failure !== undefined)
  const stopped = failed.filter(test => test.failure === 'TimeoutError' && test.name !== '(unnamed)')
  if (first.passed) return true
  if (stopped.length === 0 || stopped.length < failed.length) return false

  // The slowest tests that passed run beside the stopped ones, and show how much the computer itself sped up.
  const compared = first.tests.filter(test => test.failure === undefined).toSorted((a, b) => b.seconds - a.seconds).slice(0, COMPARED)
  const again = [...stopped, ...compared]
  const names = again.map(test => test.name.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`))
  console.log(`\n${stopped.length} stopped after ${limits.first} seconds. Each runs once more, with ${limits.second}, beside the ${compared.length} slowest that passed.\n`)
  const second = await run(folder, limits.second, ['-t', `^(${names.join('|')})$`, ...new Set(again.map(test => `./${test.file}`))])
  if (!second.passed) return false

  const sped = median(compared.map(test => test.seconds / (second.tests.find(isSame(test))?.seconds ?? test.seconds)))
  const hung = stopped.filter(test => {
    const seconds = second.tests.find(isSame(test))?.seconds ?? 0
    return seconds < limits.first && limits.first / seconds > sped
  })
  for (const test of hung) {
    console.log(`(fail) ${test.name}\n  ${test.file} was stopped after ${limits.first} seconds and then passed much faster, while the other tests ran ${sped.toFixed(1)} times as fast. Find what it waited for.`)
  }
  return hung.length === 0
}

if (import.meta.main) process.exit((await runTests(join(import.meta.dir, '..'), process.argv.slice(2))) ? 0 : 1)
