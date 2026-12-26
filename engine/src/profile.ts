import { AsyncLocalStorage } from 'node:async_hooks'
import type { CheckOutput } from './report.ts'

type Row = { readonly rule: string; readonly count: number; readonly total: number; readonly waited: number; readonly min: number; readonly max: number }

type Profile = { readonly total: number; readonly waited: number; readonly rows: readonly Row[] }

type Program = { readonly pid: number; readonly exited: Promise<number>; resourceUsage(): Usage | undefined }

type Usage = { readonly cpuTime: { readonly total: bigint | number } }

const PARSING = 'rulebook: parsing files'

const HEADINGS = ['total', 'avg', 'min', 'max', 'waited', 'count', 'rule']

const LOOK_EVERY_MS = 100

// What one row started and waits for. A program that runs, or queues for a processor, is no wait.
class Span {
  // A claude that waits for its model keeps a thread queued on a busy computer, so ps never finds it waiting. It counts its own wait.
  readonly #countsOwnWait: boolean
  readonly #running = new Set<number>()
  #requests = 0
  #waitingSince: number | undefined
  work = 0
  waited = 0

  constructor(countsOwnWait = false) {
    this.#countsOwnWait = countsOwnWait
  }

  started(program: Program): void {
    if (!this.#countsOwnWait) this.#running.add(program.pid)
    void program.exited.then(() => {
      this.#running.delete(program.pid)
      this.used(program.resourceUsage())
    })
  }

  used(usage: Usage | undefined): void {
    this.work += Number(usage?.cpuTime.total ?? 0) / 1000
  }

  async requested<T>(run: () => Promise<T>): Promise<T> {
    this.#requests += 1
    try {
      return await run()
    } finally {
      this.#requests -= 1
    }
  }

  get isWatched(): boolean {
    return this.#requests > 0 || this.#running.size > 0
  }

  // Time between two looks is a wait when both find this row waiting.
  look(isBusy: (pid: number) => boolean): void {
    const now = performance.now()
    const isWaiting = this.#requests > 0 || (this.#running.size > 0 && ![...this.#running].some(isBusy))
    if (isWaiting && this.#waitingSince !== undefined) this.waited += now - this.#waitingSince
    this.#waitingSince = isWaiting ? now : undefined
  }
}

class Profiler {
  readonly #startedAt = threadTime()
  readonly #rows = new Map<string, Row>()
  readonly #open = new Set<Span>()
  readonly #rest = new Span()
  #turn: Promise<unknown> = Promise.resolve()
  #counted = 0
  #looking: Promise<void> | undefined

  run<T>(check: () => Promise<T>): Promise<T> {
    this.#open.add(this.#rest)
    return current.run({ profiler: this, span: this.#rest, hasTurn: false }, check)
  }

  // Rules, linters, and steps share one thread, so each has it alone until it ends, and its reading holds no other row's work. The programs of the rules beside it are read between two turns.
  inTurn<T>(run: () => T | Promise<T>, span: Span): Promise<T> {
    if (current.getStore()?.hasTurn === true) return this.#spanned(span, true, run)
    const result = this.#turn.then(() => this.#spanned(span, true, run))
    this.#turn = result.catch(() => undefined).then(() => new Promise((resolve) => setImmediate(resolve)))
    return result
  }

  load<T>(run: () => T | Promise<T>): Promise<T> {
    return this.inTurn(run, this.#rest)
  }

  timed<T>(rule: string, run: () => T | Promise<T>): Promise<T> {
    const span = new Span()
    return this.inTurn(async () => {
      const started = threadTime()
      const counted = this.#counted
      try {
        return await run()
      } finally {
        this.#add(rule, this.#count(started, counted) + span.work, span.waited)
      }
    }, span)
  }

  // A rule that asks a model runs beside the others, so it never reads the thread they share.
  async asked<T>(rule: string, run: () => Promise<T>): Promise<T> {
    const span = new Span(true)
    try {
      return await this.#spanned(span, false, run)
    } finally {
      this.#add(rule, span.work, span.waited)
    }
  }

  parsing<T>(parse: () => T): T {
    const started = threadTime()
    const counted = this.#counted
    try {
      return parse()
    } finally {
      this.#add(PARSING, this.#count(started, counted), 0)
    }
  }

  watch(): void {
    if (![...this.#open].some((span) => span.isWatched)) return
    this.#looking ??= this.#look()
    this.#looking.catch(() => undefined)
  }

  async profile(): Promise<Profile> {
    await this.#looking
    this.#add('rulebook: everything else', this.#count(this.#startedAt, 0) + this.#rest.work, this.#rest.waited)
    const rows = [...this.#rows.values()].sort((a, b) => b.total - a.total)
    return { total: sum(rows.map(({ total }) => total)), waited: sum(rows.map(({ waited }) => waited)), rows }
  }

  async #spanned<T>(span: Span, hasTurn: boolean, run: () => T | Promise<T>): Promise<T> {
    this.#open.add(span)
    try {
      return await current.run({ profiler: this, span, hasTurn }, run)
    } finally {
      if (span !== this.#rest) this.#open.delete(span)
    }
  }

  async #look(): Promise<void> {
    while ([...this.#open].some((span) => span.isWatched)) {
      const program = this.#uncounted(() => startProgram(['ps', '-A', '-o', 'pid=,ppid=,state='], { stdout: 'pipe', stderr: 'pipe' }))
      const [listed, error, code] = await Promise.all([new Response(program.stdout).text(), new Response(program.stderr).text(), program.exited])
      if (code !== 0) throw new Error(`--profile-rules reads what a check waits for from ps, and ps exited ${code}: ${error.trim()}`)
      await new Promise((resolve) => setImmediate(resolve))
      this.#uncounted(() => {
        const isBusy = busyPrograms(listed)
        for (const span of this.#open) span.look(isBusy)
      })
      await Bun.sleep(LOOK_EVERY_MS)
    }
    this.#looking = undefined
  }

  #uncounted<T>(run: () => T): T {
    const started = threadTime()
    const counted = this.#counted
    const result = run()
    this.#count(started, counted)
    return result
  }

  // The thread's work since a moment, without what another row already holds of it.
  #count(started: number, counted: number): number {
    const work = Math.max(0, threadTime() - started - (this.#counted - counted))
    this.#counted += work
    return work
  }

  #add(rule: string, work: number, wait: number): void {
    const time = work + wait
    const { count, total, waited, min, max } = this.#rows.get(rule) ?? { count: 0, total: 0, waited: 0, min: Infinity, max: 0 }
    this.#rows.set(rule, { rule, count: count + 1, total: total + time, waited: waited + wait, min: Math.min(min, time), max: Math.max(max, time) })
  }
}

const current = new AsyncLocalStorage<{ readonly profiler: Profiler; readonly span: Span; readonly hasTurn: boolean }>()

const startProgram = Bun.spawn
const runProgram = Bun.spawnSync

Object.assign(Bun, {
  spawn: (...args: Parameters<typeof Bun.spawn>) => {
    const program = startProgram(...args)
    const store = current.getStore()
    store?.span.started(program)
    store?.profiler.watch()
    return program
  },
  spawnSync: (...args: Parameters<typeof Bun.spawnSync>) => {
    const ended = runProgram(...args)
    current.getStore()?.span.used(ended.resourceUsage)
    return ended
  },
})

export function timed<T>(rule: string, run: () => T | Promise<T>): T | Promise<T> {
  return current.getStore()?.profiler.timed(rule, run) ?? run()
}

export function timedModel<T>(rule: string, run: () => Promise<T>): Promise<T> {
  return current.getStore()?.profiler.asked(rule, run) ?? run()
}

export function timedRequest<T>(run: () => Promise<T>): Promise<T> {
  const store = current.getStore()
  if (store === undefined) return run()
  const answer = store.span.requested(run)
  store.profiler.watch()
  return answer
}

export function waitedForModel(milliseconds: number): void {
  const store = current.getStore()
  if (store !== undefined) store.span.waited += milliseconds
}

export function loadedInTurn<T>(load: () => T | Promise<T>): T | Promise<T> {
  return current.getStore()?.profiler.load(load) ?? load()
}

export function timedParsing<T>(parse: () => T): T {
  const store = current.getStore()
  return store === undefined ? parse() : store.profiler.parsing(parse)
}

export async function profiled(isJson: boolean, check: () => Promise<CheckOutput>): Promise<CheckOutput> {
  const profiler = new Profiler()
  const { output, exitCode } = await profiler.run(check)
  const profile = await profiler.profile()
  return { output: isJson ? JSON.stringify({ ...JSON.parse(output), profile }) : [...(output === '' ? [] : [output]), table(profile)].join('\n\n'), exitCode }
}

function threadTime(): number {
  const { user, system } = process.threadCpuUsage()
  return (user + system) / 1000
}

// ps gives the state R to a program that runs and to one that queues for a processor.
function busyPrograms(listed: string): (pid: number) => boolean {
  const states = new Map<number, string>()
  const children = new Map<number, number[]>()
  for (const line of listed.split('\n')) {
    const [pid = '', parent = '', state] = line.trim().split(/\s+/)
    if (state === undefined) continue
    states.set(Number(pid), state)
    const siblings = children.get(Number(parent))
    if (siblings === undefined) children.set(Number(parent), [Number(pid)])
    else siblings.push(Number(pid))
  }
  const isBusy = (pid: number): boolean => states.get(pid)?.startsWith('R') !== false || (children.get(pid) ?? []).some(isBusy)
  return isBusy
}

function sum(times: readonly number[]): number {
  return times.reduce((total, time) => total + time, 0)
}

function table({ total, waited, rows }: Profile): string {
  const cells = [HEADINGS, ...rows.map((row) => [milliseconds(row.total), milliseconds(row.total / row.count), milliseconds(row.min), milliseconds(row.max), milliseconds(row.waited), String(row.count), row.rule])]
  const widths = HEADINGS.slice(0, -1).map((_, column) => Math.max(...cells.map((row) => row[column]?.length ?? 0)))
  return [`Rule time (${milliseconds(total)} in all, ${milliseconds(waited)} of it waits)`, ...cells.map((row) => `  ${row.map((cell, column) => cell.padStart(widths[column] ?? 0)).join('  ')}`)].join('\n')
}

function milliseconds(time: number): string {
  return `${time.toFixed(time < 10 ? 2 : 0)}ms`
}
