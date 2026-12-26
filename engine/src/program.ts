import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type Program = { readonly path: string; readonly command: readonly string[]; readonly env: Readonly<Record<string, string>> }

type Look = { readonly worked: number; readonly isBusy: boolean }

type Listed = { readonly isReady: boolean; readonly worked: number }

const LOOK_EVERY_MS = 1000

// The program that asked for the check waits this long for its answer, so findings after it reach nobody.
const LAST_LIMIT_MS = 600_000

// profile.ts replaces Bun.spawn later, so a look is in no row of its table.
const startProgram = Bun.spawn

export async function run(program: Program, args: readonly string[], cwd: string, stdin: string | undefined, timeout: number, passing: readonly number[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const output = mkdtempSync(join(tmpdir(), 'rulebook-linter-'))
  try {
    const [stdoutFile, stderrFile] = [join(output, 'stdout'), join(output, 'stderr')]
    const child = Bun.spawn([...program.command, ...args], { cwd, env: { ...process.env, ...program.env }, stdin: stdin === undefined ? 'ignore' : new Blob([stdin]), stdout: Bun.file(stdoutFile), stderr: Bun.file(stderrFile) })
    const look = async (): Promise<Look> => {
      const programs = readPrograms(await listPrograms())
      return { worked: programs.worked(child.pid), isBusy: programs.isBusy(child.pid) }
    }
    const stop = (): Promise<number> => {
      child.kill()
      return child.exited
    }
    const code = await within(child.exited, timeout, look, stop)
    const [stdout, stderr] = [stdoutFile, stderrFile].map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : '')) as [string, string]
    if (child.signalCode !== null) throw new Error(`it stopped on ${child.signalCode}`)
    if (!passing.includes(code)) throw new Error(`it exited ${code}: ${oneLine(stderr) || oneLine(stdout)}`)
    return { code, stdout, stderr }
  } finally {
    rmSync(output, { recursive: true, force: true })
  }
}

/** Runs a linter on this thread. Its look leaves out the programs rulebook started, because ps itself is one. */
export function runHere<T>(lint: () => Promise<T>, timeout: number): Promise<T> {
  const started = threadTime()
  return within(lint(), timeout, async () => ({ worked: threadTime() - started, isBusy: readPrograms(await listPrograms()).isReady(process.pid) }))
}

/** What `work` answers. Past `timeout` on the clock it goes on while it only queues for a processor, and is stopped once it worked for `timeout`, two looks in a row find it waiting, or nobody waits for it any more. */
export async function within<T>(work: Promise<T>, timeout: number, look: () => Promise<Look>, stop?: () => Promise<unknown>, lastLimit = LAST_LIMIT_MS): Promise<T> {
  const started = performance.now()
  let hasEnded = false
  const end = (): void => {
    hasEnded = true
  }
  const ended = work.then(end, end)
  await pause(timeout, ended)
  let wasWaiting = false
  while (!hasEnded) {
    const seen = await look().catch(() => undefined)
    if (hasEnded) break
    if (seen === undefined || seen.worked >= timeout || (wasWaiting && !seen.isBusy) || performance.now() - started >= lastLimit) {
      await stop?.()
      throw new Error(`it ran past ${seconds(timeout)}`)
    }
    wasWaiting = !seen.isBusy
    await pause(LOOK_EVERY_MS, ended)
  }
  return work
}

/** Every program on the computer, as ps lists it now. */
export async function listPrograms(): Promise<string> {
  const ps = startProgram(['ps', '-A', '-o', 'pid=,ppid=,state=,time='], { stdout: 'pipe', stderr: 'pipe' })
  const [listed, error, code] = await Promise.all([new Response(ps.stdout).text(), new Response(ps.stderr).text(), ps.exited])
  if (code !== 0) throw new Error(`rulebook reads what a check waits for from ps, and ps exited ${code}: ${error.trim()}`)
  return listed
}

/** What a listing says of a program, and `isBusy` and `worked` also of its children. ps gives the state R to a program that runs and to one that queues for a processor. */
export function readPrograms(listed: string): { isReady(pid: number): boolean; isBusy(pid: number): boolean; worked(pid: number): number } {
  const programs = new Map<number, Listed>()
  const children = new Map<number, number[]>()
  for (const line of listed.split('\n')) {
    const [pid, parent, state, time] = line.trim().split(/\s+/)
    if (time === undefined) continue
    programs.set(Number(pid), { isReady: state?.startsWith('R') === true, worked: millisecondsOf(time) })
    const siblings = children.get(Number(parent))
    if (siblings === undefined) children.set(Number(parent), [Number(pid)])
    else siblings.push(Number(pid))
  }
  const isReady = (pid: number): boolean => programs.get(pid)?.isReady !== false
  const isBusy = (pid: number): boolean => isReady(pid) || (children.get(pid) ?? []).some(isBusy)
  const worked = (pid: number): number => (children.get(pid) ?? []).reduce((total, child) => total + worked(child), programs.get(pid)?.worked ?? 0)
  return { isReady, isBusy, worked }
}

export function threadTime(): number {
  const { user, system } = process.threadCpuUsage()
  return (user + system) / 1000
}

// macOS writes 1:02.34 and Linux 1-02:03:04.
function millisecondsOf(time: string): number {
  const [clock = '', days = '0'] = time.split('-').reverse()
  return clock.split(':').reduce((total, part) => total * 60 + Number(part), Number(days) * 24) * 1000
}

async function pause(milliseconds: number, ended: Promise<void>): Promise<void> {
  let timer: Timer | undefined
  await Promise.race([ended, new Promise<void>((resolve) => (timer = setTimeout(resolve, milliseconds)))])
  clearTimeout(timer)
}

export function seconds(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${ms / 1000} s`
}

export function oneLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ')
}
