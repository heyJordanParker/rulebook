import * as api from './api.ts'

export type SyntaxProblem = { readonly message: string; readonly file: string; readonly line: number }

type BunProblem = { readonly message: string; readonly position?: { readonly file: string; readonly line: number } | null }

let isRegistered = false

function syntaxProblemOf(error: unknown): SyntaxProblem | undefined {
  const { message, position } = (error instanceof AggregateError ? error.errors[0] : error) as BunProblem
  return position ? { message, file: position.file, line: position.line } : undefined
}

export function syntaxProblem(source: string): SyntaxProblem | undefined {
  try {
    new Bun.Transpiler({ loader: 'ts' }).transformSync(source)
    return undefined
  } catch (error) {
    const problem = syntaxProblemOf(error)
    if (problem === undefined) throw error
    return problem
  }
}

export async function importDefault(path: string): Promise<unknown> {
  if (!isRegistered) {
    Bun.plugin({
      name: 'rulebook',
      setup(build) {
        build.module('@cmodjs/rulebook', () => ({ exports: { ...api }, loader: 'object' }))
      },
    })
    isRegistered = true
  }
  const loaded: { default?: unknown } = await import(path).catch((error: unknown) => {
    const problem = syntaxProblemOf(error)
    throw new Error(`${path}: ${problem === undefined ? (error instanceof Error ? error.message : String(error)) : `${problem.message} at ${problem.file}:${problem.line}.`}`)
  })
  if (loaded.default === undefined) throw new Error(`${path} has no default export.`)
  return loaded.default
}
