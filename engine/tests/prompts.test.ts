import { expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { check, edit, home, NOTHING, project, useProject, write } from './project.ts'

setDefaultTimeout(600_000)
useProject()

function linkedRule(): { dotfiles: string; rule: string } {
  const dotfiles = join(home, 'dotfiles')
  const rule = write(join(project, 'rules', 'style.md'), '<!-- a maintainer note \u2014 keep it short -->\n@gone.md\n')
  mkdirSync(join(dotfiles, 'rules'), { recursive: true })
  symlinkSync(join(project, 'rules'), join(dotfiles, 'rules', 'inbox'))
  mkdirSync(join(home, '.claude'))
  symlinkSync(join(dotfiles, 'rules'), join(home, '.claude', 'rules'))
  return { dotfiles, rule }
}

test("a CLAUDE.md's imports are linted as Prompts, and an import that points at no file is an error that quotes its line", async () => {
  write(join(project, 'CLAUDE.md'), '@extra.md\n@include included.md\n`@literal.md`\n@gone.md\n')
  for (const name of ['extra.md', 'included.md', 'literal.md']) write(join(project, name), 'Run it \u2014 now.\n')
  const run = await check(['--skip=agentic'])
  expect(run.code).toBe(1)
  expect(run.stdout).toBe([
    'CLAUDE.md',
    '  2  error  rulebook/imports  The import names include, which is not a file. Fix the path or remove the import.',
    '     > @include included.md',
    '  4  error  rulebook/imports  The import names gone.md, which is not a file. Fix the path or remove the import.',
    '     > @gone.md',
    '',
    'extra.md',
    '  1  error  global/block-em-dashes  Split the sentence at the em dash.',
    '     > Run it \u2014 now.',
    '',
    '3 errors, 0 warnings in 2 files',
    '',
  ].join('\n'))
})

test('frontmatter and the comments Claude Code removes are never checked, and a comment Claude sees is', async () => {
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '---\ntitle: Rules \u2014 for agents\n---\n# Rules\n\n<!-- a maintainer note \u2014 keep it short -->\n\n- Keep it short. <!-- a note \u2014 in a list item -->\n' })
  expect(answer.refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  8  error  global/block-em-dashes  Split the sentence at the em dash.\n     > - Keep it short. <!-- a note \u2014 in a list item -->')
})

test('an edit to a file a CLAUDE.md imports is checked as a Prompt', async () => {
  write(join(project, 'CLAUDE.md'), '@docs/style.md\n')
  const file = write(join(project, 'docs', 'style.md'), 'Keep it short.\n')
  const answer = await edit('Edit', { file_path: file, old_string: 'Keep it short.', new_string: 'Keep it short \u2014 always.' })
  expect(answer.refuse).toBe('Edit to docs/style.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Keep it short \u2014 always.')
})

test('a code or text file a CLAUDE.md imports is never a Prompt, because only markdown is', async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'CLAUDE.md'), '@docs/style.txt\n@src/schema.ts\n')
  const file = write(join(project, 'docs', 'style.txt'), `Keep it short ${dash} always.\n`)
  write(join(project, 'src', 'schema.ts'), `export const note = 'short ${dash} always'\n`)
  const run = await check(['--skip=agentic'])
  expect(run.stdout).not.toContain('style.txt')
  expect(run.stdout).not.toContain('schema.ts')
  expect((await edit('Edit', { file_path: file, old_string: 'always', new_string: 'every time' })).refuse).toBeUndefined()
})

test('an edit to a file a CLAUDE.md imports two hops deep is read as Claude Code reads it and checked', async () => {
  write(join(project, 'CLAUDE.md'), '@docs/guide.md\n')
  write(join(project, 'docs', 'guide.md'), '@style.md\n')
  const file = write(join(project, 'docs', 'style.md'), '<!-- a maintainer note -->\nKeep it short.\n')
  const answer = await edit('Edit', { file_path: file, old_string: '<!-- a maintainer note -->\nKeep it short.', new_string: '<!-- a maintainer note \u2014 hidden -->\nKeep it short \u2014 always.' })
  expect(answer.refuse).toBe('Edit to docs/style.md refused. Fix every error, then edit again.\n\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Keep it short \u2014 always.')
})

test('imports load four hops deep, the way Claude Code loads them', async () => {
  write(join(project, 'CLAUDE.md'), '@docs/1.md\n')
  for (const hop of [1, 2, 3, 4, 5]) write(join(project, 'docs', `${hop}.md`), `@${hop + 1}.md\nRun it \u2014 now.\n`)
  const flagged = [1, 2, 3, 4].map((hop) => `docs/${hop}.md\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n`).join('')
  expect((await check(['--skip=agentic'])).stdout).toBe(`${flagged}4 errors, 0 warnings in 5 files\n`)
})

test('a project CLAUDE.md imports from outside the project only when ~/.claude.json approves it', async () => {
  write(join(project, 'CLAUDE.md'), '@../outside.md\n')
  const outside = write(join(home, 'outside.md'), 'Run it \u2014 now.\n')
  expect((await check(['--skip=agentic'])).stdout).toBe('0 errors, 0 warnings in 1 file\n')
  write(join(home, '.claude.json'), JSON.stringify({ projects: { [project]: { hasClaudeMdExternalIncludesApproved: true } } }))
  expect((await check(['--skip=agentic'])).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a CLAUDE.md under ~/.claude imports from anywhere', async () => {
  write(join(home, '.claude', 'CLAUDE.md'), '@../outside.md\n')
  const outside = write(join(home, 'outside.md'), 'Run it \u2014 now.\n')
  expect((await check(['--skip=agentic'], undefined, join(home, '.claude'))).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a .claude/rules file reads as Claude Code reads it: its frontmatter and comments are never checked, and its imports are', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['.claude/rules/style.md'] }\n`)
  write(join(project, '.claude', 'rules', 'style.md'), '---\npaths:\n  - "src/**"\ndescription: Style \u2014 for src\n---\n<!-- a maintainer note \u2014 keep it short -->\n@extra.md\n@gone.md\n')
  write(join(project, '.claude', 'rules', 'extra.md'), 'Run it \u2014 now.\n')
  expect((await check(['--skip=agentic'])).stdout).toBe([
    '.claude/rules/extra.md',
    '  1  error  global/block-em-dashes  Split the sentence at the em dash.',
    '     > Run it \u2014 now.',
    '',
    '.claude/rules/style.md',
    '  8  error  rulebook/imports  The import names .claude/rules/gone.md, which is not a file. Fix the path or remove the import.',
    '     > @gone.md',
    '',
    '2 errors, 0 warnings in 2 files',
    '',
  ].join('\n'))
})

test('a rules file that ~/.claude/rules links to reads as a user rules file, which imports from anywhere', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['**/rules/*.md'] }\n`)
  const rule = write(join(project, 'packages', 'claude', 'rules', 'style.md'), '<!-- a maintainer note \u2014 keep it short -->\n@../../../../outside.md\n')
  mkdirSync(join(home, '.claude'))
  symlinkSync(join(project, 'packages', 'claude', 'rules'), join(home, '.claude', 'rules'))
  const outside = write(join(home, 'outside.md'), 'Run it \u2014 now.\n')
  expect(await edit('Write', { file_path: rule, content: '<!-- a note \u2014 edited -->\n@../../../../outside.md\n' })).toEqual(NOTHING)
  expect((await check(['--skip=agentic'])).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a write through ~/.claude/rules, a link into the project, is checked as a write to the file the link reaches, for an existing file, a new one, and one in a new folder', async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { files: ['rules/**/*.md'] }\n`)
  write(join(project, 'rules', 'scope.md'), 'Keep it short.\n')
  mkdirSync(join(home, '.claude'))
  symlinkSync(join(project, 'rules'), join(home, '.claude', 'rules'))
  for (const name of ['scope.md', 'new.md']) {
    expect((await edit('Write', { file_path: join(home, '.claude', 'rules', name), content: 'Keep it short.\n@gone.md\n' })).refuse).toBe(`Edit to rules/${name} refused. Fix every error, then edit again.\n\n  2  error  rulebook/imports  The import names rules/gone.md, which is not a file. Fix the path or remove the import.\n     > @gone.md`)
  }
  expect((await edit('Write', { file_path: join(home, '.claude', 'rules', 'new-folder', 'x.md'), content: `Run it ${dash} now.\n` })).refuse).toBe(`Edit to rules/new-folder/x.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
})

test('a rules file in a folder that a symlinked subfolder of ~/.claude/rules reaches reads as a user rules file in its own repository', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['rules/*.md'] }\n`)
  linkedRule()
  expect((await check(['--skip=agentic'])).stdout).toBe('rules/style.md\n  2  error  rulebook/imports  The import names rules/gone.md, which is not a file. Fix the path or remove the import.\n     > @gone.md\n\n1 error, 0 warnings in 1 file\n')
})

test('the repository that holds the symlinked subfolder lints each rules file behind it once, even through a link back to itself', async () => {
  const { dotfiles, rule } = linkedRule()
  symlinkSync(join(project, 'rules'), join(project, 'rules', 'again'))
  Bun.spawnSync(['git', 'init', '-q'], { cwd: dotfiles })
  write(join(dotfiles, 'rulebook.config.ts'), `export default { files: ['rules/**/*.md'] }\n`)
  expect((await check(['--skip=agentic'], undefined, dotfiles)).stdout).toBe(`${rule}\n  2  error  rulebook/imports  The import names ${join(project, 'rules', 'gone.md')}, which is not a file. Fix the path or remove the import.\n     > @gone.md\n\n1 error, 0 warnings in 1 file\n`)
})

test("a project .claude/rules folder's symlinked subfolder that leaves the project is linted only when ~/.claude.json approves it", async () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['.claude/rules/**/*.md'] }\n`)
  const shared = write(join(home, 'shared', 'style.md'), '<!-- a maintainer note \u2014 keep it short -->\nRun it \u2014 now.\n')
  mkdirSync(join(project, '.claude', 'rules'), { recursive: true })
  symlinkSync(join(home, 'shared'), join(project, '.claude', 'rules', 'shared'))
  expect((await check(['--skip=agentic'])).stdout).toBe('0 errors, 0 warnings in 0 files\n')
  write(join(home, '.claude.json'), JSON.stringify({ projects: { [project]: { hasClaudeMdExternalIncludesApproved: true } } }))
  expect((await check(['--skip=agentic'])).stdout).toBe(`${shared}\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 1 file\n`)
})

test('recommended warns on a link, a path, a script, or a package manager the project does not have', async () => {
  write(join(project, 'package.json'), JSON.stringify({ scripts: { test: 'bun test' } }))
  write(join(project, 'bun.lock'), '')
  write(join(project, 'docs', 'guide.md'), '# Guide\n')
  write(join(project, 'tools', 'package.json'), JSON.stringify({ scripts: { build: 'bun build.ts' } }))
  write(join(project, 'tools', 'src', 'main.ts'), '')
  const note = (await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: ['See [the guide](docs/guide.md) and [setup](docs/setup.md).', 'Read `docs/guide.md` and `docs/old.md`.', 'Run `bun run test`, then `bun run lint`.', 'Install with `npm install`.', 'For example `docs/new.md` holds it.', 'In `tools/`, `bun run build` compiles `src/main.ts`.'].join('\n') })).note ?? ''
  expect(note.split('\n').filter((line) => /^\s+\d+\s+warning/.test(line)).map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    '1 warning rulebook/broken-links The link names docs/setup.md, which does not exist. Fix the path or remove the link.',
    '2 warning rulebook/stale-references `docs/old.md` does not exist. Fix the name, or remove the reference.',
    '3 warning rulebook/stale-references `bun run lint` runs the script lint, which package.json does not hold.',
    "4 warning rulebook/toolchain-contradictions This line runs npm, and this project's lockfile belongs to bun. Run bun instead.",
  ])
})

test('recommended warns on a paragraph a Prompt repeats, in itself or from a CLAUDE.md every agent there already reads', async () => {
  const paragraph = 'Run the whole test suite before you report a change as done, and paste the summary line it prints.'
  write(join(project, 'CLAUDE.md'), `# Facts\n\n${paragraph}\n`)
  write(join(project, 'rulebook.config.ts'), "export default { files: ['**/*.md'] }\n")
  const note = (await edit('Write', { file_path: join(project, 'docs', 'CLAUDE.md'), content: `${paragraph}\n\nShort line.\n\n${paragraph}\n` })).note ?? ''
  expect(note.split('\n').filter((line) => /^\s+\d+\s+warning/.test(line)).map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    '1 warning rulebook/duplicate-instructions This paragraph repeats CLAUDE.md:3, which every agent here already reads. Keep one of them.',
    '5 warning rulebook/duplicate-instructions This paragraph repeats line 1. Keep one of them.',
    '5 warning rulebook/duplicate-instructions This paragraph repeats CLAUDE.md:3, which every agent here already reads. Keep one of them.',
  ])
})

test('unchecked-claims, once a config turns it on, flags each absolute instruction outside code, quotes, and headings', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'rulebook/unchecked-claims': 'warn' } }\n")
  const note = (await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '# Never mind\n\nNever run `git stash`.\nRun `never-ending` jobs.\nHe said "always".\nYou must commit.\n' })).note ?? ''
  expect(note.split('\n').filter((line) => /^\s+\d+\s+warning/.test(line)).map((line) => line.trim().split(/\s+/).slice(0, 3).join(' '))).toEqual(['3 warning rulebook/unchecked-claims', '6 warning rulebook/unchecked-claims'])
})

test('a Skill names paths of the project it runs in, and a link with a placeholder names no file, so neither warns', async () => {
  write(join(project, 'docs', 'guide.md'), '# Guide\n')
  expect(await edit('Write', { file_path: join(project, '.claude', 'skills', 'ship', 'SKILL.md'), content: 'Write `docs/release.md` first.\n' })).toEqual(NOTHING)
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Link each note as [name](topics/<topic>/<file>).\n' })).toEqual(NOTHING)
})
