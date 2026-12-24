import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type Program = { readonly path: string; readonly command: readonly string[]; readonly env: Readonly<Record<string, string>> }

export async function run(program: Program, args: readonly string[], cwd: string, stdin: string | undefined, timeout: number, passing: readonly number[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const output = mkdtempSync(join(tmpdir(), 'rulebook-linter-'))
  try {
    const [stdoutFile, stderrFile] = [join(output, 'stdout'), join(output, 'stderr')]
    const started = performance.now()
    const child = Bun.spawn([...program.command, ...args], { cwd, env: { ...process.env, ...program.env }, stdin: stdin === undefined ? 'ignore' : new Blob([stdin]), stdout: Bun.file(stdoutFile), stderr: Bun.file(stderrFile), timeout })
    const code = await child.exited
    const [stdout, stderr] = [stdoutFile, stderrFile].map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : '')) as [string, string]
    if (child.signalCode !== null) throw new Error(performance.now() - started >= timeout ? `it ran past ${seconds(timeout)}` : `it stopped on ${child.signalCode}`)
    if (!passing.includes(code)) throw new Error(`it exited ${code}: ${oneLine(stderr) || oneLine(stdout)}`)
    return { code, stdout, stderr }
  } finally {
    rmSync(output, { recursive: true, force: true })
  }
}

export async function within<T>(work: Promise<T>, timeout: number, late?: () => void): Promise<T> {
  let timer: Timer | undefined
  const ranPast = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      late?.()
      reject(new Error(`it ran past ${seconds(timeout)}`))
    }, timeout)
  })
  try {
    return await Promise.race([work, ranPast])
  } finally {
    clearTimeout(timer)
  }
}

export function seconds(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${ms / 1000} s`
}

export function oneLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ')
}
