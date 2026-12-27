import { expect, test } from 'bun:test'
import { cpSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { answered, ask, check, edit, git, home, lineRule, NOTHING, project, rulebook, toolCall, useProject, write } from './project.ts'

useProject()

test("a project config turns a global rule off or changes its level, and adds the project's own rules", async () => {
  write(join(project, 'rulebook.config.ts'), `import { defineConfig } from '@cmodjs/rulebook'
export default defineConfig({ plugins: { app: './rules' }, rules: { 'global/block-em-dashes': 'warn', 'global/block-hedging': 'off' } })
`)
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rules','block-npm-run.ts'), lineRule('Run just, never npm run.', 'npm run', "message: 'Run just.', "))
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} probably.\nRun npm run migrate.\n` })
  expect(answer.refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  2  error  app/block-npm-run  Run just.\n     > Run npm run migrate.\n\nWarnings:\n  1  warning  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} probably.`)
})

test("a file in packages/a/ with its own rulebook.config.ts uses that config plus the global config, and not the root's, unless it extends the root's", async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': 'off' } }\n`)
  write(join(project, 'packages', 'a', 'rulebook.config.ts'), `export default { files: ['**/*.md'] }\n`)
  const nested = join(project, 'packages', 'a', 'docs', 'x.md')
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` })).toEqual(NOTHING)
  expect((await edit('Write', { file_path: nested, content: `Run it ${dash} now.\n` })).refuse).toBe(`Edit to packages/a/docs/x.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
  write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  write(nested, `Run it ${dash} now.\n`)
  write(join(project, 'notes', 'y.md'), `Run it ${dash} now.\n`)
  expect((await check(['--skip=agentic'])).stdout).toBe(`packages/a/docs/x.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 error, 0 warnings in 2 files\n`)

  write(join(project, 'packages', 'a', 'rulebook.config.ts'), `export default { extends: ['../../rulebook.config.ts'], files: ['**/*.md'] }\n`)
  expect(await edit('Write', { file_path: nested, content: `Run it ${dash} now.\n` })).toEqual(NOTHING)
  expect((await check(['--skip=agentic'])).stdout).toBe('0 errors, 0 warnings in 2 files\n')
})

test("a project with no config of its own, under a folder that holds one, uses that folder's config plus the global config, until the project holds its own", async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(home, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': 'warn' } }\n`)
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} probably.\n` })
  expect(answer.refuse).toBeUndefined()
  expect(answer.findings).toEqual([
    { rule: 'global/block-em-dashes', line: 1, level: 'warning', message: 'Split the sentence at the em dash.', quote: `Run it ${dash} probably.`, isExisting: false },
    { rule: 'global/block-hedging', line: 1, level: 'warning', message: 'Check the claim, then state it.', quote: `Run it ${dash} probably.`, isExisting: false },
  ])
  write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  expect((await check(['--skip=agentic'])).stdout).toBe(`CLAUDE.md\n  1  warning  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n0 errors, 1 warning in 1 file\n`)

  write(join(project, 'rulebook.config.ts'), 'export default {}\n')
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} again.\n` })).refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} again.`)
})

test("extends: ['../rulebook.config.ts'] merges the global config, then each extends entry, then the config's own keys, so a later rules setting turns an inherited rule to 'warn'", async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, rules: { 'global/block-em-dashes': 'off', 'global/block-hedging': 'error' } }\n`)
  write(join(project, 'rules','block-npm-run.ts'), lineRule('Run just, never npm run.', 'npm run', "message: 'Run just.', "))
  write(join(project, 'a', 'rulebook.config.ts'), `export default { extends: ['../rulebook.config.ts'], rules: { 'global/block-em-dashes': 'warn' } }\n`)
  const answer = await edit('Write', { file_path: join(project, 'a', 'CLAUDE.md'), content: `Run it ${dash} probably.\nRun npm run migrate.\n` })
  expect(answer.findings).toEqual([
    { rule: 'global/block-em-dashes', line: 1, level: 'warning', message: 'Split the sentence at the em dash.', quote: `Run it ${dash} probably.`, isExisting: false },
    { rule: 'global/block-hedging', line: 1, level: 'error', message: 'Check the claim, then state it.', quote: `Run it ${dash} probably.`, isExisting: false },
    { rule: 'app/block-npm-run', line: 2, level: 'error', message: 'Run just.', quote: 'Run npm run migrate.', isExisting: false },
  ])
})

test("in a worktree of the repository that holds the global config, that worktree's copy checks the work in its folder, and the global one checks the rest", async () => {
  const dash = String.fromCharCode(0x2014)
  const rules = join(project, 'rules')
  cpSync(join(home, 'config', 'rulebook'), rules, { recursive: true })
  rmSync(join(home, 'config', 'rulebook'), { recursive: true })
  symlinkSync(rules, join(home, 'config', 'rulebook'))
  git('add', '.')
  git('commit', '-q', '-m', 'rules')
  const worktree = join(home, 'worktree')
  git('worktree', 'add', '-q', worktree)
  const copy = join(worktree, 'rules')
  write(join(copy, 'rules', 'block-npm-run.ts'), lineRule('Run just, never npm run.', 'npm run', "message: 'Run just.', files: ['@command', '**/*.md'], "))

  const run = (cwd: string) => toolCall({ tool_name: 'Bash', tool_input: { command: 'npm run build' }, cwd })
  expect((await run(copy))?.refuse).toContain('global/block-npm-run  Run just.')
  expect(await run(worktree)).toEqual(NOTHING)
  expect(await run(rules)).toEqual(NOTHING)

  write(join(copy, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  git('-C', worktree, 'add', '.')
  expect(rulebook(['check', '--staged'], undefined, copy).stdout).toContain('1  error  global/block-em-dashes')
  write(join(copy, 'CLAUDE.md'), 'Run it now.\n')
  git('-C', worktree, 'add', '.')
  expect(rulebook(['check', '--staged'], undefined, copy)).toMatchObject({ code: 0, stderr: '' })
})

test("another repository's config that names a plugin as the global one does still fails and names both", async () => {
  cpSync(join(home, 'config', 'rulebook'), project, { recursive: true })
  expect((await check(['--skip=agentic'])).stderr).toContain('the plugin "global" is already named by')
})

test('a missing extends path fails and names it', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { extends: ['./shared/rulebook.config.ts'] }\n`)
  const run = await check(['--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe(`rulebook: ${join(project, 'rulebook.config.ts')}: extends "./shared/rulebook.config.ts", but ${join(project, 'shared', 'rulebook.config.ts')} is not a file.\n`)
})

test('a broken CLAUDE.md import is not flagged with no config, and is flagged once a config extends recommended, which needs no files of its own', async () => {
  rmSync(join(home, 'config'), { recursive: true })
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '@gone.md\n' })).toEqual(NOTHING)
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `import { defineConfig, recommended } from '@cmodjs/rulebook'\nexport default defineConfig({ extends: [recommended], plugins: { global: './rules' } })\n`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), lineRule("Don't run x.", 'Run x.'))
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '@gone.md\n' })).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  rulebook/imports  The import names gone.md, which is not a file. Fix the path or remove the import.\n     > @gone.md')
  expect((await edit('Write', { file_path: join(project, '.claude', 'skills', 'deploy', 'SKILL.md'), content: 'Run x.\n' })).refuse).toBe("Edit to .claude/skills/deploy/SKILL.md refused. Fix every error, then edit again.\n\n  1  error  global/block-x  Don't run x.\n     > Run x.")
  expect(await edit('Write', { file_path: join(project, 'docs', 'notes.md'), content: 'Run x.\n' })).toEqual(NOTHING)
})

test('with no config no rule is on and an agent may run rulebook approve, and once a config extends recommended the rule against it is listed and refuses', async () => {
  const approve = { tool_name: 'Bash', tool_input: { command: 'rulebook approve "git push"' } }
  const listed = () => (JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string }[] }[] }).folders.flatMap(({ rules }) => rules.map(({ id }) => id))
  rmSync(join(home, 'config'), { recursive: true })
  expect(listed()).toEqual([])
  expect(await toolCall(approve)).toEqual(NOTHING)
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `import { defineConfig, recommended } from '@cmodjs/rulebook'\nexport default defineConfig({ extends: [recommended] })\n`)
  expect(listed()).toContain('rulebook/no-self-approval')
  expect((await toolCall(approve))?.refuse).toContain('Only a person runs rulebook approve.')
})

test('an agent reads that a name comes before its use only for the files a type checker checks', async () => {
  const told = () => (JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; files: { source: string; flags: string }[] }[] }[] }).folders.flatMap(({ rules }) => rules).find(({ id }) => id === 'rulebook/define-before-use')?.files.map(({ source, flags }) => new RegExp(source, flags)) ?? []
  const covers = (path: string) => told().some((file) => file.test(path))
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `import { defineConfig, recommended } from '@cmodjs/rulebook'\nexport default defineConfig({ extends: [recommended] })\n`)
  write(join(project, 'rulebook.config.ts'), `export default { linters: ['stylelint'] }\n`)
  expect(covers('src/app.ts')).toBe(false)
  write(join(project, 'rulebook.config.ts'), `export default { linters: ['bun'] }\n`)
  expect(covers('src/app.ts')).toBe(true)
  expect(covers('src/view.tsx')).toBe(true)
  expect(covers('CLAUDE.md')).toBe(false)
})

test('a config that names a rule no plugin holds fails loudly', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/no-such-rule': 'off' } }\n`)
  const run = rulebook(['check', '--stdin-file-path=CLAUDE.md'], 'x\n')
  expect(run.code).toBe(2)
  expect(run.stderr).toContain('sets the rule "global/no-such-rule", which no plugin holds')
})

test('a config that sets timeout on a static rule fails and names the rule', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { timeout: 600 } } }\n`)
  const run = await check(['--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe('rulebook: A rulebook config sets timeout on global/block-em-dashes, a static rule, which runs no agent.\n')
})

test("a turned-on plugin's rulebook.config.ts registers no message until a config extends it", async () => {
  write(join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'inbox@market': true } }))
  write(join(home, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'inbox@market': [{ scope: 'user', installPath: join(home, 'cache', 'inbox@market') }] } }))
  write(join(home, 'cache', 'inbox@market', 'rulebook.config.ts'), `export default { messages: { inbox: { tools: ['mcp__inbox__*'] } } }\n`)
  const messages = async () => (JSON.parse(rulebook(['inspect', 'rules']).stdout) as { messages: { name: string }[] }).messages.map(({ name }) => name)
  expect(await messages()).toEqual(['@reply', '@finish', '@command'])

  write(join(project, 'rulebook.config.ts'), `export default { extends: ['~/cache/inbox@market/rulebook.config.ts'] }\n`)
  expect(await messages()).toEqual(['@reply', '@finish', '@command', '@inbox'])
})

test("CLAUDE_CONFIG_DIR moves Claude Code's config folder: a file in its rules/ reads as a user rules file", async () => {
  const dash = String.fromCharCode(0x2014)
  const claude = join(home, 'moved-claude')
  write(join(claude, 'rulebook.config.ts'), `export default { files: ['rules/*.md'], rules: { 'global/block-em-dashes': { files: ['**'] } } }\n`)
  write(join(claude, 'rules', 'style.md'), `<!-- a maintainer note ${dash} keep it short -->\n@../../outside.md\n`)
  const outside = write(join(home, 'outside.md'), `Run it ${dash} now.\n`)

  expect((await check(['--skip=agentic'], undefined, claude)).stdout).toBe(`rules/style.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > <!-- a maintainer note ${dash} keep it short -->\n\n1 error, 0 warnings in 1 file\n`)
  expect((await check(['--skip=agentic'], undefined, claude, { CLAUDE_CONFIG_DIR: claude })).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 error, 0 warnings in 2 files\n`)
})

test("a legacy .config.json in Claude Code's config folder replaces ~/.claude.json while it holds anything, as Claude Code reads it", async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'CLAUDE.md'), '@../outside.md\n')
  const outside = write(join(home, 'outside.md'), `Run it ${dash} now.\n`)
  write(join(home, '.claude.json'), JSON.stringify({ projects: { [project]: { hasClaudeMdExternalIncludesApproved: true } } }))
  write(join(home, '.claude', '.config.json'), JSON.stringify({ projects: {} }))
  expect((await check(['--skip=agentic'])).stdout).toBe('0 errors, 0 warnings in 1 file\n')
  write(join(home, '.claude', '.config.json'), '')
  expect((await check(['--skip=agentic'])).stdout).toBe(`${outside}\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 error, 0 warnings in 2 files\n`)
})

test('a later rules setting merges over an earlier one key by key, and a severity written as a string sets only the severity', async () => {
  const dash = String.fromCharCode(0x2014)
  const levels = async (global: string, local: string) => {
    write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `export default { plugins: { global: './rules' }, files: ['**/CLAUDE.md'], rules: { 'global/block-em-dashes': ${global} } }\n`)
    write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': ${local} } }\n`)
    return ((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` })).findings as { level: string }[]).map(({ level }) => level)
  }
  expect(await levels("{ runs: 'manual' }", "'warn'")).toEqual([])
  expect(await levels("'warn'", "{ files: ['**/CLAUDE.md'] }")).toEqual(['warning'])
  expect(await levels("'off'", "{ files: ['**/CLAUDE.md'] }")).toEqual([])
})

test('a rule with no files, in a project whose configs list no files, is named as checking no file', async () => {
  write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), 'export default {}\n')
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-todo.ts'), "export default { description: \"Don't leave TODO.\", create: () => ({}) }\n")
  expect((await check(['--skip=agentic'])).stdout).toBe("The rule app/block-todo has no files, and no config lists files, so it checks no file. Give the rule files, such as files: ['**/*.ts'].\n\n0 errors, 0 warnings in 0 files\n")
})

test("the rules a question names override every config for that one check, as a later config would, and leave the next check alone", async () => {
  const dash = String.fromCharCode(0x2014)
  const write = { tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} probably.\n` } }
  const answer = (rules: Record<string, string>) => answered('call', { ...write, rules })
  expect(await answer({ 'global/block-em-dashes': 'off', 'global/block-hedging': 'off' })).toEqual(NOTHING)
  expect((await answer({ 'global/block-em-dashes': 'warn' })).note).toContain('1  warning  global/block-em-dashes')
  expect((await answer({ 'global/block-em-dashes': 'off', 'global/block-hedging': 'ask' })).ask).toContain('1  ask  global/block-hedging')
  expect((await answer({ 'app/not-a-rule': 'off' })).refuse).toContain('1  error  global/block-em-dashes')
  expect((await answer({})).refuse).toContain('1  error  global/block-em-dashes')
  expect(await (await ask('call', { ...write, rules: { 'global/block-em-dashes': 'never' } })).text()).toBe(`"rules" maps each rule name to "error", "warn", "ask", "shadow", or "off", as a config's rules do.`)
})
