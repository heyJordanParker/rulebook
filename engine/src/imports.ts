import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, extname, join, relative } from 'node:path'

export const SCRIPTS = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']
export const DATA = ['.css', '.json', '.jsonc']

export function filesReached(folder: string, file: string, text: string): ReadonlySet<string> {
  const real = realpathSync(folder)
  const reached = new Set<string>()
  const waiting: string[] = []
  const follow = (from: string, paths: readonly string[]): void => {
    for (const path of paths) {
      const imported = resolvedImport(path, dirname(from))
      if (imported?.startsWith(`${real}/`) && !imported.includes('/node_modules/')) waiting.push(join(folder, relative(real, imported)))
    }
  }
  follow(file, importPaths(file, text))
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    if (reached.has(next)) continue
    reached.add(next)
    if (next !== file) follow(next, importPathsOnDisk(next))
  }
  return reached
}

const importsRead = new Map<string, { readonly modified: number; readonly paths: readonly string[] }>()

function importPathsOnDisk(file: string): readonly string[] {
  const modified = statSync(file, { throwIfNoEntry: false })?.mtimeMs
  if (modified === undefined) return []
  const read = importsRead.get(file)
  if (read?.modified === modified) return read.paths
  const paths = importPaths(file, readFileSync(file, 'utf8'))
  importsRead.set(file, { modified, paths })
  return paths
}

export function importPaths(file: string, text: string): readonly string[] {
  if (!SCRIPTS.includes(extname(file))) return []
  try {
    return new Bun.Transpiler({ loader: file.endsWith('x') ? 'tsx' : /\.[cm]?ts$/.test(file) ? 'ts' : 'jsx' }).scanImports(text.replace(/^#!.*/, '')).map(({ path }) => path)
  } catch {
    return []
  }
}

function resolvedImport(path: string, folder: string): string | undefined {
  try {
    return Bun.resolveSync(path, folder)
  } catch {
    return undefined
  }
}
