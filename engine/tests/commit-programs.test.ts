import { beforeEach, expect, test } from 'bun:test'
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { home, project, rulebook, useLinterProject, write } from './linter-project.ts'

useLinterProject()

const CLEAN = (files: string) => ({ code: 0, stdout: `0 errors, 0 warnings in ${files}\n`, stderr: '' })

beforeEach(() => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-todo.yml'), "description: Don't leave TODO.\nfiles: ['**/*.txt']\nregex: TODO\n")
})

function git(...args: readonly string[]): void {
  expect(Bun.spawnSync(['git', ...args], { cwd: project }).exitCode).toBe(0)
}

test('rulebook check --staged starts as many git programs for thirty files as for one', () => {
  const log = write(join(home, 'git.log'), '')
  chmodSync(write(join(home, 'bin', 'git'), `#!/bin/sh\necho started >> ${log}\nexec ${Bun.which('git')} "$@"\n`), 0o755)
  const started = (files: string): number => {
    writeFileSync(log, '')
    expect(rulebook(['check', '--staged'], undefined, `${join(home, 'bin')}:${process.env.PATH}`)).toEqual(CLEAN(files))
    return readFileSync(log, 'utf8').split('started').length - 1
  }
  write(join(project, 'notes-0.txt'), 'Note.\n')
  git('add', 'notes-*.txt')
  const one = started('1 file')
  for (const index of Array.from({ length: 30 }).keys()) write(join(project, `notes-${index}.txt`), 'Note.\n')
  git('add', 'notes-*.txt')
  expect(started('30 files')).toBe(one)
})

test('rulebook check --staged checks a commit that adds a submodule', () => {
  write(join(project, 'notes.txt'), 'Note.\n')
  git('add', 'notes.txt')
  git('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},library`)
  expect(rulebook(['check', '--staged'])).toEqual(CLEAN('1 file'))
})
