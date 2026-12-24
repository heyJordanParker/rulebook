import { AsyncLocalStorage } from 'node:async_hooks'
import type { CheckOutput } from './report.ts'

type Row = { readonly rule: string; readonly count: number; readonly total: number; readonly min: number; readonly max: number }

type Profile = { readonly total: number; readonly rows: readonly Row[] }

const PARSING = 'rulebook: parsing files'

const HEADINGS = ['total', 'avg', 'min', 'max', 'count', 'rule']

class Profiler {
  readonly #started = performance.now()
  readonly #rows = new Map<string, Row>()
  readonly #spans: (readonly [number, number])[] = []
  #turn: Promise<unknown> = Promise.resolve()

  async timed<T>(rule: string, run: () => T | Promise<T>): Promise<T> {
    const started = performance.now()
    const parsed = this.#parsed()
    try {
      return await run()
    } finally {
      const ended = performance.now()
      this.#spans.push([started, ended])
      this.#add(rule, Math.max(0, ended - started - (this.#parsed() - parsed)))
    }
  }

  // Rules share one thread, so each runs in its own turn. One that waits for another program passes its turn on, and its time is that wait.
  inTurn<T>(rule: string, run: () => T | Promise<T>): Promise<T> {
    const result = this.#turn.then(() => this.timed(rule, run))
    this.#turn = this.#turn.then(() => Promise.race([result.catch(() => undefined), new Promise((resolve) => setImmediate(resolve))]))
    return result
  }

  parsing<T>(parse: () => T): T {
    const started = performance.now()
    try {
      return parse()
    } finally {
      const ended = performance.now()
      this.#spans.push([started, ended])
      this.#add(PARSING, ended - started)
    }
  }

  profile(): Profile {
    const total = performance.now() - this.#started
    this.#add('rulebook: everything else', Math.max(0, total - this.#covered()))
    return { total, rows: [...this.#rows.values()].sort((a, b) => b.total - a.total) }
  }

  #parsed(): number {
    return this.#rows.get(PARSING)?.total ?? 0
  }

  #covered(): number {
    let covered = 0
    let end = 0
    for (const [from, to] of this.#spans.toSorted((a, b) => a[0] - b[0])) {
      covered += Math.max(0, to - Math.max(from, end))
      end = Math.max(end, to)
    }
    return covered
  }

  #add(rule: string, time: number): void {
    const { count, total, min, max } = this.#rows.get(rule) ?? { count: 0, total: 0, min: Infinity, max: 0 }
    this.#rows.set(rule, { rule, count: count + 1, total: total + time, min: Math.min(min, time), max: Math.max(max, time) })
  }
}

const profilers = new AsyncLocalStorage<Profiler>()

export function timed<T>(rule: string, run: () => T | Promise<T>): T | Promise<T> {
  return profilers.getStore()?.timed(rule, run) ?? run()
}

export function timedInTurn<T>(rule: string, run: () => T | Promise<T>): T | Promise<T> {
  return profilers.getStore()?.inTurn(rule, run) ?? run()
}

export function timedParsing<T>(parse: () => T): T {
  const profiler = profilers.getStore()
  return profiler === undefined ? parse() : profiler.parsing(parse)
}

export function profiled(isJson: boolean, check: () => Promise<CheckOutput>): Promise<CheckOutput> {
  const profiler = new Profiler()
  return profilers.run(profiler, async () => {
    const { output, exitCode } = await check()
    const profile = profiler.profile()
    return { output: isJson ? JSON.stringify({ ...JSON.parse(output), profile }) : [...(output === '' ? [] : [output]), table(profile)].join('\n\n'), exitCode }
  })
}

function table({ total, rows }: Profile): string {
  const cells = [HEADINGS, ...rows.map((row) => [milliseconds(row.total), milliseconds(row.total / row.count), milliseconds(row.min), milliseconds(row.max), String(row.count), row.rule])]
  const widths = HEADINGS.slice(0, -1).map((_, column) => Math.max(...cells.map((row) => row[column]?.length ?? 0)))
  return [`Rule execution time (${milliseconds(total)} in all)`, ...cells.map((row) => `  ${row.map((cell, column) => cell.padStart(widths[column] ?? 0)).join('  ')}`)].join('\n')
}

function milliseconds(time: number): string {
  return `${time.toFixed(time < 10 ? 2 : 0)}ms`
}
