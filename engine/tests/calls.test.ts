import { expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { answered, check, edit, ENGINEER, home, lineRule, NOTHING, ORCHESTRATOR, patternProject, project, rulebook, toolCall, useProject, write } from './project.ts'

setDefaultTimeout(600_000)
useProject()

test('the call question checks each shell command as @command, so a rule sees every program the line runs, however a wrapper or a codex shell carries it', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-npx.ts'), "export default { description: 'Run the project scripts, never npx.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'npx') context.report({ node: command }) } }) }\n")
  const refusal = (line: string) => `Command refused. Fix every error, then send it again.\n\n  1  error  app/block-npx  Run the project scripts, never npx.\n     > ${line}`
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'npx tsc', description: 'Type-check' } }))?.refuse).toBe(refusal('npx tsc'))
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'sudo env CI=1 /usr/local/bin/npx tsc' } }))?.refuse).toBe(refusal('sudo env CI=1 /usr/local/bin/npx tsc'))
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'bash -c "npx tsc"' } }))?.refuse).toBe(refusal('bash -c "npx tsc"'))
  expect((await toolCall({ tool_name: 'shell_command', tool_input: { command: ['/bin/zsh', '-lc', 'npx tsc'] } }))?.refuse).toBe(refusal('npx tsc'))
  expect(await toolCall({ tool_name: 'Bash', tool_input: { command: 'bun run check', description: 'npx would be slower' } })).toEqual(NOTHING)
  expect(await toolCall({ tool_name: 'Bash', tool_input: { command: 'git commit -m "drop npx"' } })).toEqual(NOTHING)
  expect(await toolCall({ tool_name: 'Read', tool_input: { file_path: 'x' } })).toBeNull()
})

test('a Command names the command that runs it, so a rule tells an rm the shell runs from one sudo, xargs, or find runs', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-run-rm.ts'), "export default { description: 'Run rm yourself.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'rm' && command.runner !== undefined) context.report({ node: command }) } }) }\n")
  for (const line of ['sudo rm x', 'ls | xargs rm', 'find build -exec rm {} \\;', 'sudo bash -c "rm x"']) expect((await toolCall({ tool_name: 'Bash', tool_input: { command: line } }))?.refuse).toContain('app/block-run-rm')
  for (const line of ['rm x', 'echo $(rm x)', '(rm x)', 'cd build && rm x']) expect(await toolCall({ tool_name: 'Bash', tool_input: { command: line } })).toEqual(NOTHING)
})

test("a Command's folder is the absolute folder it runs in, from the call's folder, so a rule reads the same folder in the server as in a fresh process", async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-build-rm.ts'), "import { join } from 'node:path'\nexport default { description: 'Delete nothing in src/build.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'rm' && command.folder === join(context.root, 'src', 'build')) context.report({ node: command }) } }) }\n")
  const src = join(project, 'src')
  mkdirSync(join(src, 'build'), { recursive: true })
  for (const [cwd, line] of [[src, 'cd build && rm x'], [join(src, 'build'), 'rm x'], [project, 'cd ~/project/src/build && rm x'], [project, 'cd $HOME/project/src/build && rm x']]) expect((await toolCall({ tool_name: 'Bash', tool_input: { command: line }, cwd }))?.refuse).toContain('app/block-build-rm')
  for (const [cwd, line] of [[src, 'rm x'], [project, 'cd build && rm x']]) expect(await toolCall({ tool_name: 'Bash', tool_input: { command: line }, cwd })).toEqual(NOTHING)
})

test('a rule reads who makes the call, and a finding on the root of the file refuses an edit whatever lines it writes', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-reviewer-writes.ts'), "export default { description: 'A reviewer never writes.', files: ['**', '@command'], create: (context) => { if (context.call?.agentType === 'reviewer' && context.call.agentId !== undefined) context.report({ node: context.sourceCode.ast }); return {} } }\n")
  const file = write(join(project, 'notes.md'), 'One.\nTwo.\n')
  const reviewer = { session_id: 'session', agent_type: 'reviewer', agent_id: 'agent-1' }
  expect((await toolCall({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Two.', new_string: 'Three.' }, ...reviewer }))?.refuse).toContain('app/block-reviewer-writes')
  expect((await toolCall({ tool_name: 'NotebookEdit', tool_input: { notebook_path: join(project, 'book.ipynb'), new_source: 'x = 1' }, ...reviewer }))?.refuse).toContain('app/block-reviewer-writes')
  expect((await toolCall({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Four.', new_string: 'Five.' }, ...reviewer }))?.refuse).toBe('Edit to notes.md refused. Fix every error, then edit again.\n\n  1  error  app/block-reviewer-writes  A reviewer never writes.')
  expect((await toolCall({ tool_name: 'Edit', tool_input: { file_path: join(project, 'missing.md'), old_string: 'One.', new_string: 'Two.' }, ...reviewer }))?.refuse).toContain('app/block-reviewer-writes')
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'ls' }, ...reviewer }))?.refuse).toContain('app/block-reviewer-writes')
  expect(await toolCall({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Two.', new_string: 'Three.' }, session_id: 'session', agent_type: 'reviewer' })).toEqual(NOTHING)
})

test('a reply rule reads which session wrote the reply, so a rule for one session refuses no other session', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'require-tick-report.ts'), "export default { description: 'The orchestrator reports each tick.', files: ['@reply'], create: (context) => { if (context.call?.session === 'orchestrator' && context.call.transcriptPath === '/transcripts/orchestrator.jsonl' && !context.sourceCode.text.includes('Tick')) context.report({ node: context.sourceCode.ast }); return {} } }\n")
  const stop = (input: Record<string, unknown>) => answered('stop', { reply: 'Done.', ...input })
  expect((await stop({ session_id: 'orchestrator', transcript_path: '/transcripts/orchestrator.jsonl' })).refuse).toContain('app/require-tick-report')
  expect((await stop({ session_id: 'builder', transcript_path: '/transcripts/builder.jsonl' })).refuse).toBeUndefined()
  expect((await stop({ session_id: 'orchestrator', transcript_path: '/transcripts/orchestrator.jsonl', reply: 'Tick 4 done.' })).refuse).toBeUndefined()
})

test('a pattern and a script rule with roles refuse a session that holds one of them, and pass every other session, a full run, and a session with no role', async () => {
  patternProject('block-pushes', "description: Never push.\nroles: [engineer, analyst]\ncommand: git push\ninvalid: ['git push']\n")
  write(join(project, 'rules', 'block-todo.ts'), lineRule("Don't leave TODO.", 'TODO', "files: ['**/*.md'], roles: ['engineer'], "))
  write(join(project, 'rules', 'block-stash.yml'), 'description: Never stash.\ncommand: git stash\n')
  const command = async (line: string, roles?: readonly string[]) => (await toolCall({ tool_name: 'Bash', tool_input: { command: line }, ...(roles === undefined ? {} : { roles }) }))?.refuse
  const notes = join(project, 'notes.md')
  const writes = async (roles?: readonly string[]) => (await toolCall({ tool_name: 'Write', tool_input: { file_path: notes, content: 'TODO\n' }, ...(roles === undefined ? {} : { roles }) }))?.refuse
  expect(await command('git push', ENGINEER)).toContain('app/block-pushes')
  expect(await command('git push', ['reviewer', 'analyst'])).toContain('app/block-pushes')
  expect(await writes(ENGINEER)).toContain('app/block-todo')
  for (const roles of [ORCHESTRATOR, [], undefined]) expect([await command('git push', roles), await writes(roles)]).toEqual([undefined, undefined])
  for (const roles of [ENGINEER, ORCHESTRATOR, undefined]) expect(await command('git stash', roles)).toContain('app/block-stash')
  write(notes, 'TODO\n')
  expect(await check(['--skip=agentic'])).toMatchObject({ code: 0, stdout: expect.not.stringContaining('block-todo') })
})

test("a rule's roles show in inspect rules, its rule test still runs, and its valid command contradicts only a rule for a role they share", async () => {
  const rule = patternProject('allow-status', "description: Never stash.\ncommand: git stash\nvalid: ['git status']\nroles: [orchestrator]\n")
  write(join(project, 'rules', 'block-git.yml'), 'description: Never run git.\ncommand: git\nroles: [engineer]\n')
  write(join(project, 'rules', 'block-todo.ts'), lineRule("Don't leave TODO.", 'TODO', "files: ['docs/*.md'], roles: ['engineer'], "))
  const { folders } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; roles?: string[] }[] }[] }
  expect(folders[0]?.rules.filter(({ id }) => id.startsWith('app/') || id === 'global/block-em-dashes').map(({ id, roles }) => [id, roles])).toEqual([['global/block-em-dashes', undefined], ['app/allow-status', ORCHESTRATOR], ['app/block-git', ENGINEER], ['app/block-todo', ENGINEER]])
  expect((await check(['--skip=agentic', rule])).code).toBe(0)
  write(join(project, 'rules', 'block-git.yml'), 'description: Never run git.\ncommand: git\nroles: [engineer, orchestrator]\n')
  expect((await check(['--skip=agentic', rule])).stdout).toContain('app/block-git refuses this valid example of app/allow-status')
  const ruleTest = write(join(project, 'tests', 'todo.md'), '<!-- rulebook-expect app/block-todo -->\nTODO\n')
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, tests: ['tests/*.md'] }\n")
  expect(await check(['--skip=agentic', ruleTest])).toMatchObject({ code: 0 })
})

const BROKEN_INTAKE_RULE =(keys: string) => `export default { description: "Don't write the intake file from a shell command.", files: ['@command'], ${keys} create: () => { throw new Error('SHARP_LOOP is not set.') } }\n`

test('a guard rule that throws refuses the call it covers unless its failurePolicy is ignore, so a broken setup never lets a guarded call through', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'fail',"))
  const sed = { tool_name: 'Bash', tool_input: { command: "sed -i '' 's/a/b/' $SHARP_LOOP/intake.md" } }
  expect((await toolCall(sed))?.refuse).toBe("Command refused. Fix every error, then send it again.\n\n  1  error  app/block-intake-shell-writes  The rule did not run: SHARP_LOOP is not set.\n     > sed -i '' 's/a/b/' $SHARP_LOOP/intake.md")
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE(''))
  expect((await toolCall(sed))?.refuse).toContain('app/block-intake-shell-writes  The rule did not run: SHARP_LOOP is not set.')
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'ignore',"))
  expect(await toolCall(sed)).toMatchObject({ failures: ['app/block-intake-shell-writes did not run on @command: SHARP_LOOP is not set.'] })
  expect((await toolCall(sed))?.refuse).toBeUndefined()
})

test('a rule checks its matchConditions before it runs, so a rule that fails refuses only the calls it is about', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'fail', matchConditions: [{ name: 'names-intake', expression: (context) => context.sourceCode.text.includes('intake.md') }],"))
  expect(await toolCall({ tool_name: 'Bash', tool_input: { command: 'ln -s ../../.claude/settings.local.json .claude/settings.local.json' } })).toEqual(NOTHING)
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: "sed -i '' 's/a/b/' $SHARP_LOOP/intake.md" } }))?.refuse).toContain('app/block-intake-shell-writes  The rule did not run: SHARP_LOOP is not set.')
  write(join(project, 'rules', 'block-intake-shell-writes.ts'), BROKEN_INTAKE_RULE("failurePolicy: 'fail', matchConditions: [{ name: 'reads-loop', expression: () => { throw new Error('the loop folder is gone.') } }, { name: 'names-intake', expression: (context) => context.sourceCode.text.includes('intake.md') }],"))
  expect(await toolCall({ tool_name: 'Bash', tool_input: { command: 'ls' } })).toEqual(NOTHING)
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'cat intake.md' } }))?.refuse).toContain('app/block-intake-shell-writes  The rule did not run: the match condition reads-loop failed: the loop folder is gone.')
})

test('a rule that failed never refuses a write to a rulebook config or rule file, and a rule that ran still checks them', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-setup-specifics.ts'), "export default { description: 'Name no private setting.', files: ['**'], failurePolicy: 'fail', create: () => { throw new Error('SHARP_FROZEN is not set.') } }\n")
  write(join(project, 'rules', 'block-rules-off.ts'), "export default { description: 'Turn no rule off.', files: ['rulebook.config.ts'], create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes(\"'off'\")) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n")
  const config = "export default { plugins: { app: './rules' }, rules: { 'app/block-setup-specifics': { failurePolicy: 'ignore' } } }\n"
  expect(await edit('Write', { file_path: join(project, 'rulebook.config.ts'), content: config })).toEqual({ note: 'Edit to rulebook.config.ts allowed, but not every rule checked it:\n\napp/block-setup-specifics did not run on rulebook.config.ts: SHARP_FROZEN is not set.', failures: ['app/block-setup-specifics did not run on rulebook.config.ts: SHARP_FROZEN is not set.'], findings: [] })
  expect((await edit('Write', { file_path: join(project, 'rules', 'block-setup-specifics.ts'), content: "export default { description: 'Name no private setting.', files: ['**'], create: () => ({}) }\n" })).refuse).toBeUndefined()
  expect((await edit('Write', { file_path: join(project, 'notes.md'), content: 'Notes.\n' })).refuse).toContain('app/block-setup-specifics  The rule did not run: SHARP_FROZEN is not set.')
  expect((await edit('Write', { file_path: join(project, 'rulebook.config.ts'), content: "export default { plugins: { app: './rules' }, rules: { 'app/block-setup-specifics': 'off' } }\n" })).refuse).toContain('app/block-rules-off')
})

test("an ask rule asks the person before an agent's call, and counts as an error where nobody can answer: a commit, rulebook check, or a reply", async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'ask-before-pushing.ts'), "export default { description: 'Ask before pushing.', files: ['@command', '@reply', 'docs/**'], severity: 'ask', create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes('git push')) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n")
  const ask = 'Command needs your approval:\n\n  1  ask  app/ask-before-pushing  Ask before pushing.\n     > git push'
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'git push' } }))?.ask).toBe(ask)
  expect(await toolCall({ tool_name: 'Bash', tool_input: { command: 'git status' } })).toEqual(NOTHING)
  expect(await edit('Write', { file_path: join(project, 'docs', 'deploy.md'), content: 'Run git push.\n' })).toMatchObject({ ask: 'Edit to docs/deploy.md needs your approval:\n\n  1  ask  app/ask-before-pushing  Ask before pushing.\n     > Run git push.' })
  expect(rulebook(['check', '--stdin-file-path=@reply'], 'Then git push.\n')).toEqual({ code: 1, stdout: 'Reply refused. Fix every error, then write the whole reply again.\n\n  1  error  app/ask-before-pushing  Ask before pushing.\n     > Then git push.\n', stderr: '' })
  write(join(project, 'docs', 'deploy.md'), 'Run git push.\n')
  expect(await check(['docs/deploy.md'])).toMatchObject({ code: 1, stdout: expect.stringContaining('1  error  app/ask-before-pushing') })
})

test('a command rule refuses each command its patterns match, words in order and flags anywhere, and leaves out each "!" pattern', async () => {
  patternProject('block-git-stash', "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\n")
  for (const line of ['git stash', 'git stash push -m x', 'cd a && /usr/bin/git stash', 'sudo git stash pop']) expect((await toolCall({ tool_name: 'Bash', tool_input: { command: line } }))?.refuse).toContain('app/block-git-stash')
  for (const line of ['git stash list', 'git status', 'echo git stash']) expect(await toolCall({ tool_name: 'Bash', tool_input: { command: line } })).toEqual(NOTHING)
})

test('a shadow rule refuses nothing, and logs what it would have refused', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'shadow' } }\n")
  const answer = await toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: 'Run it \u2014 now.\n' }, session_id: 's1' })
  expect(answer).toMatchObject({ findings: [{ level: 'shadow' }] })
  expect(answer?.refuse).toBeUndefined()
  const events = readFileSync(join(home, 'state', 'events.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { kind: string; subject: string; rules: string[] })
  expect(events.map(({ kind, subject, rules }) => ({ kind, subject, rules }))).toEqual([{ kind: 'shadow', subject: 'CLAUDE.md', rules: ['global/block-em-dashes'] }])
  write(join(project, 'CLAUDE.md'), `Run it ${String.fromCharCode(0x2014)} now.\n`)
  expect((await check(['--skip=agentic'])).stdout).toContain('0 errors, 0 warnings, 1 shadow in 1 file')
})

test('an approval lets one refused call through once, and the next one is refused', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-git-push.yml'), "description: Ask before pushing.\ncommand: git push\n")
  write(join(home, 'state', 'approvals', '1.json'), JSON.stringify({ subject: 'git push', expires: Date.now() + 60_000 }))
  write(join(home, 'state', 'approvals', '2.json'), JSON.stringify({ subject: 'git push --force', expires: Date.now() - 1 }))
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'git push' } }))?.note).toBe('git push was allowed once, because a person ran `rulebook approve` for it.')
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'git push' } }))?.refuse).toContain('app/block-git-push')
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'git push --force' } }))?.refuse).toContain('app/block-git-push')
  expect(existsSync(join(home, 'state', 'approvals', '2.json'))).toBe(false)
})

test('an agent never approves its own call', async () => {
  expect((await toolCall({ tool_name: 'Bash', tool_input: { command: 'rulebook approve "git push"' } }))?.refuse).toContain('rulebook/no-self-approval')
  expect(await toolCall({ tool_name: 'Bash', tool_input: { command: 'rulebook status' } })).toEqual(NOTHING)
})

test('a finish rule refuses the end of a turn whose last edit came after the last passing run, and a failed run never counts', async () => {
  patternProject('require-tests', "description: Run the tests after the last edit.\nfinish: { run: 'bun test', after: ['src/**'] }\nvalid: ['edit src/a.ts -> run bun test']\ninvalid: ['run bun test -> edit src/a.ts']\n")
  const session = { session_id: 's1' }
  const record = (tool_name: string, tool_input: Record<string, unknown>, success = true, output = '') => answered('record', { tool_name, tool_input, success, output, ...session })
  const finish = () => answered('stop', session)
  expect((await finish()).refuse).toBeUndefined()
  await record('Write', { file_path: join(project, 'notes.md'), content: 'x\n' })
  expect((await finish()).refuse).toBeUndefined()
  await record('Write', { file_path: join(project, 'src', 'a.ts'), content: 'x\n' })
  expect((await finish()).refuse).toContain('app/require-tests')
  await record('Bash', { command: 'bun test' }, false)
  expect((await finish()).refuse).toContain('app/require-tests')
  await record('Bash', { command: 'bun test | tail -5' }, true, '3 pass\n1 fail\n1 failed')
  expect((await finish()).refuse).toContain('app/require-tests')
  await record('Bash', { command: 'bun test' })
  expect((await finish()).refuse).toBeUndefined()
  expect((await check(['--skip=agentic', join(project, 'rules', 'require-tests.yml')])).code).toBe(0)
})

test("rulebook keeps a session's steps only where a finish rule is on, for any role, and counts its refusals in a file of their own", async () => {
  const session = { session_id: 's2' }
  const kept = (folder: string) => join(home, 'state', folder, 's2.jsonl')
  const record = () => answered('record', { tool_name: 'Bash', tool_input: { command: 'bun test' }, success: true, output: '', ...session })
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-npx.ts'), "export default { description: 'Run the project scripts, never npx.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'npx') context.report({ node: command }) } }) }\n")
  const refused = () => toolCall({ tool_name: 'Bash', tool_input: { command: 'npx tsc' }, ...session })
  await record()
  expect(existsSync(kept('sessions'))).toBe(false)
  expect((await refused())?.refuse).toStartWith('Command refused.')
  expect((await refused())?.refuse).toStartWith('Refused again (attempt 2)')
  expect(existsSync(kept('sessions'))).toBe(false)
  expect(readFileSync(kept('refusals'), 'utf8').trimEnd().split('\n')).toHaveLength(2)
  patternProject('require-tests', "description: Run the tests after the last edit.\nroles: ['engineer']\nfinish: { run: 'bun test', after: ['src/**'] }\nvalid: ['edit src/a.ts -> run bun test']\ninvalid: ['run bun test -> edit src/a.ts']\n")
  await record()
  expect(readFileSync(kept('sessions'), 'utf8')).toContain('run bun test')
})
