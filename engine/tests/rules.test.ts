import { expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { agenticRule, check, edit, home, lineRule, NOTHING, patternProject, project, rulebook, toolCall, useProject, write } from './project.ts'

useProject()

test('a pattern rule flags each match of its ast-grep rule at its first line, and never a comment or a string', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['src/**/*.ts'] }\n`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-console-log.yml'), "description: Don't log to the console.\nlanguage: typescript\nfiles: ['**/*.ts']\nrule:\n  pattern: console.log($$$ARGS)\n")
  write(join(project, 'src', 'app.ts'), "// console.log('in a comment')\nconst text = \"console.log('in a string')\"\nconsole.log(\n  text,\n)\n")
  expect((await check(['--skip=agentic', 'src/app.ts'])).stdout).toBe("src/app.ts\n  3  error  global/block-console-log  Don't log to the console.\n     > console.log(\n\n1 error, 0 warnings in 1 file\n")
})

test('a pattern rule in PHP flags a PHP file', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { files: ['**/*.php'] }\n`)
  write(join(home, 'config', 'rulebook', 'rules', 'block-var-dump.yml'), "description: Don't leave var_dump in the code.\nlanguage: php\nrule:\n  pattern:\n    context: '<?php var_dump($$$ARGS);'\n    selector: function_call_expression\n")
  write(join(project, 'debug.php'), '<?php\n$user = load();\nvar_dump($user);\n')
  expect((await check(['--skip=agentic', 'debug.php'])).stdout).toBe("debug.php\n  3  error  global/block-var-dump  Don't leave var_dump in the code.\n     > var_dump($user);\n\n1 error, 0 warnings in 1 file\n")
})

test('a rule in a subfolder carries the folder in its name, and a config or rulebook-expect comment that names it without the folder fails and names it', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'writing', 'block-x.ts'), lineRule("Don't write x.", 'x', "message: 'Remove the x.', "))
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Run x.\n' })).refuse).toContain('1  error  global/writing/block-x  Remove the x.')

  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'block-x.md'), '<!-- rulebook-expect global/block-x -->\nRun x.\n')
  expect((await check([ruleTest])).stdout).toContain('1  error  global/block-x  This rulebook-expect comment expects global/block-x to flag line 2, and it does not.')

  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-x': 'off' } }\n`)
  const run = rulebook(['check', '--stdin-file-path=CLAUDE.md'], 'Run x.\n')
  expect(run.code).toBe(2)
  expect(run.stderr).toContain('A rulebook config sets the rule "global/block-x", which no plugin holds. The rules are rulebook/imports, rulebook/no-suppressions, rulebook/define-before-use, rulebook/no-self-approval, rulebook/broken-links, rulebook/stale-references, rulebook/toolchain-contradictions, rulebook/duplicate-instructions, rulebook/unchecked-claims, global/block-em-dashes, global/block-hedging, global/writing/block-x.')
})

test('a rule of any kind without a description checks nothing, every other rule still checks, and the rules listing and a full run name it once', async () => {
  const dash = String.fromCharCode(0x2014)
  const rules = join(home, 'config', 'rulebook', 'rules')
  const undescribed = {
    'block-x.ts': `export default { create: () => ({}) }\n`,
    'block-y.md': '---\nmodel: haiku\n---\n\nReport each y.\n',
    'block-z.yml': 'language: typescript\nrule:\n  pattern: z\n',
  }
  write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\n`)
  for (const [name, text] of Object.entries(undescribed)) {
    const rule = write(join(rules, name), text)
    const failure = `${rule}: a rule needs a description: the Rule in one line of plain words, such as "Don't write em dashes." The rule global/${name.slice(0, name.lastIndexOf('.'))} checks nothing until it loads.`
    expect(await check(['--skip=agentic'])).toEqual({ code: 1, stdout: `CLAUDE.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n${failure}\n\n1 error, 0 warnings in 1 file\n`, stderr: '' })
    expect((JSON.parse(rulebook(['inspect', 'rules']).stdout) as { failures: string[] }).failures).toEqual([failure])
    expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} again.\n` })).toEqual({
      refuse: `Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} again.`,
      failures: [],
      findings: [{ rule: 'global/block-em-dashes', line: 1, level: 'error', message: 'Split the sentence at the em dash.', quote: `Run it ${dash} again.`, isExisting: false }],
    })
    rmSync(rule)
  }
})

test("a project's rule that fails to load leaves the global rules checking that project, and a config setting for it is no error", async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, rules: { 'app/require-readme-sections': 'warn' } }\n`)
  const rule = write(join(project, 'rules','require-readme-sections.ts'), `export default { create: () => ({}) }\n`)
  const listing = rulebook(['inspect', 'rules'])
  expect(listing.stderr).toBe('')
  expect((JSON.parse(listing.stdout) as { failures: string[] }).failures).toEqual([`${rule}: a rule needs a description: the Rule in one line of plain words, such as "Don't write em dashes." The rule app/require-readme-sections checks nothing until it loads.`])
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` })).refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
})

test('rulebook inspect rules lists, for the project folder, each rule that is on with its id, description, severity, metadata, whether it covers every file or a message, and a regular expression for each path it covers, each registered message with a regular expression for each tool that sends it, and the files and folders the rules come from', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, messages: { inbox: { tools: ['mcp__inbox__*'] } }, rules: { 'global/block-hedging': 'off', 'global/block-em-dashes': 'warn' } }\n`)
  write(join(project, 'rules', 'block-npm-run.md'), '---\ndescription: Run just, never npm run.\nfiles: ["**", "@reply"]\nseverity: ask\nmetadata:\n  mode: build\n---\n\nReport each npm run.\n')
  const run = rulebook(['inspect', 'rules'])
  const listed = { source: expect.any(String), flags: '' }
  expect(run.stderr).toBe('')
  expect(JSON.parse(run.stdout)).toEqual({
    root: project,
    sources: [join(home, 'config', 'rulebook', 'rulebook.config.ts'), join(project, 'rulebook.config.ts'), join(home, 'config', 'rulebook', 'rules'), join(project, 'rules')],
    folders: [{
      path: '',
      rules: [
        { id: 'rulebook/imports', description: 'Import only files that exist.', severity: 'error', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/define-before-use', description: 'Write what code uses before the code that uses it: first the import, the declaration, the export, or the new file, then the edit that uses it.', severity: 'error', metadata: {}, isEverywhere: false, files: [] },
        { id: 'rulebook/no-self-approval', description: 'After a refusal, finish the task in a way every rule allows, even one that changes what was asked, and say what changed. Only when the rule refuses something it was never meant to catch, leave that part undone instead of rewording it. Report the rule to its owner with the refused call, and finish that part once it is fixed. Only a person approves the refused call.', severity: 'error', metadata: {}, isEverywhere: true, files: [listed] },
        { id: 'rulebook/broken-links', description: 'Link only files that exist.', severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/stale-references', description: 'Name only files, scripts, and make targets that exist.', severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/toolchain-contradictions', description: "Name the package manager this project's lockfile names.", severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'rulebook/duplicate-instructions', description: "Don't repeat a paragraph in a Prompt, or from a CLAUDE.md, AGENTS.md, or GEMINI.md above it.", severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'global/block-em-dashes', description: "Don't write em dashes.", severity: 'warn', metadata: {}, isEverywhere: false, files: Array(10).fill(listed) },
        { id: 'app/block-npm-run', description: 'Run just, never npm run.', severity: 'ask', metadata: { mode: 'build' }, isEverywhere: true, files: [listed, listed] },
      ],
    }],
    messages: [
      { name: '@reply', tools: [] },
      { name: '@finish', tools: [] },
      { name: '@command', tools: [listed, listed, listed] },
      { name: '@inbox', tools: [listed] },
    ],
    failures: [],
  })
})

test('rulebook inspect rules lets the mod tell that a rule from packages/a/rulebook.config.ts applies to packages/a/x.md and not to packages/b/x.md', async () => {
  write(join(project, 'packages', 'a', 'rulebook.config.ts'), `export default { plugins: { a: './rules' } }\n`)
  write(join(project, 'packages', 'a', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", files: ['**/*.md'], create: () => ({}) }\n`)
  write(join(project, 'packages', 'b', 'rulebook.config.ts'), 'export default {}\n')
  const { folders } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { path: string; rules: { id: string; files: { source: string; flags: string }[] }[] }[] }
  const rulesFor = (path: string) => {
    const folder = folders.filter((each) => each.path === '' || path.startsWith(`${each.path}/`)).sort((a, b) => b.path.length - a.path.length)[0]
    return (folder?.rules ?? []).filter((rule) => rule.files.some(({ source, flags }) => new RegExp(source, flags).test(path))).map(({ id }) => id)
  }
  expect(folders.map(({ path }) => path)).toEqual(['', 'packages/a', 'packages/b'])
  expect(rulesFor('packages/a/x.md')).toEqual(['a/block-x'])
  expect(rulesFor('packages/b/x.md')).toEqual([])
  expect(rulesFor('notes/x.md')).toEqual([])
})

test('each regular expression rulebook inspect rules lists covers the paths and @-names its glob covers', async () => {
  const paths = ['CLAUDE.md', 'packages/claude/CLAUDE.md', '.claude/rules/style.md', '.env', 'src', 'src/app.ts', 'src/lib/deep/util.ts', '@reply', '@inbox', '@inbox/proposal/x.md']
  const covered: [string, string[]][] = [
    ['**', ['CLAUDE.md', 'packages/claude/CLAUDE.md', '.claude/rules/style.md', '.env', 'src', 'src/app.ts', 'src/lib/deep/util.ts']],
    ['**/*.md', ['CLAUDE.md', 'packages/claude/CLAUDE.md', '.claude/rules/style.md']],
    ['**/CLAUDE.md', ['CLAUDE.md', 'packages/claude/CLAUDE.md']],
    ['*.md', ['CLAUDE.md']],
    ['.claude/rules/*.md', ['.claude/rules/style.md']],
    ['.*', ['.env']],
    ['src/**', ['src/app.ts', 'src/lib/deep/util.ts']],
    ['src/*.ts', ['src/app.ts']],
    ['{src,packages}/**/*.{ts,md}', ['packages/claude/CLAUDE.md', 'src/app.ts', 'src/lib/deep/util.ts']],
    ['@reply', ['@reply']],
    ['@inbox', ['@inbox']],
    ['@inbox/**', ['@inbox/proposal/x.md']],
    ['@*', ['@reply', '@inbox']],
  ]
  const globs = covered.map(([glob]) => glob)
  write(join(project, 'rulebook.config.ts'), `export default { messages: { inbox: { folder: '../inbox-items' } }, rules: { 'global/block-em-dashes': { files: ${JSON.stringify(globs)} } } }\n`)
  const { folders } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; files: { source: string; flags: string }[] }[] }[] }
  const listed = folders[0]?.rules.find(({ id }) => id === 'global/block-em-dashes')?.files ?? []
  expect(listed.map(({ source, flags }, index) => [globs[index], paths.filter((path) => new RegExp(source, flags).test(path))])).toEqual(covered)
})

test('a rule test passes while each rulebook-expect comment fires, and fails on one that stops firing or a flag no comment expects', async () => {
  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'block-em-dashes.md'), '<!-- rulebook-expect global/block-em-dashes -->\nRun it \u2014 now.\n\nRun it now.\n')
  expect((await check([ruleTest])).code).toBe(0)
  write(ruleTest, '<!-- rulebook-expect global/block-em-dashes -->\nRun it now.\n\nRun it \u2014 now.\n')
  const run = await check([ruleTest])
  expect(run.code).toBe(1)
  expect(run.stdout).toContain('1  error  global/block-em-dashes  This rulebook-expect comment expects global/block-em-dashes to flag line 2, and it does not.')
  expect(run.stdout).toContain('4  error  global/block-em-dashes  Split the sentence at the em dash. (no rulebook-expect comment expects this flag)')
})

test("a rule test skips each rulebook-expect comment of a rule outside the run's scope, and still fails one that names no rule", async () => {
  agenticRule('require-true-facts', 'runs: manual')
  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'require-true-facts.md'), '<!-- rulebook-expect global/require-true-facts -->\nThe sky is green.\n')
  expect(await check(['--skip=agentic', ruleTest])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  expect(await edit('Write', { file_path: ruleTest, content: '<!-- rulebook-expect global/require-true-facts -->\nThe grass is blue.\n' })).toEqual(NOTHING)
  write(ruleTest, '<!-- rulebook-expect global/no-such-rule -->\nThe sky is green.\n')
  expect((await check(['--skip=agentic', ruleTest])).stdout).toContain('1  error  global/no-such-rule  This rulebook-expect comment expects global/no-such-rule to flag line 2, and it does not.')
})

test('a rulebook-expect comment outside a rule test is an error, and one shown in a code block is text', async () => {
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '<!-- rulebook-expect global/block-em-dashes -->\nRun it now.\n' })
  expect(answer.refuse).toContain('1  error  rulebook/expect-comments  A rulebook-expect comment works only in a rule test. Remove it.')
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '```md\n<!-- rulebook-expect global/block-em-dashes -->\n```\n' })).toEqual(NOTHING)
})

test('a rulebook-expect comment on the last line of a rule test expects a flag on the whole file', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-long-notes.ts'), "export default { description: 'Keep a note under 4 lines.', files: ['**/*.md'], create: ({ sourceCode, report }) => { if (sourceCode.lines.length >= 4) report({ node: sourceCode.ast }); return {} } }\n")
  const ruleTest = write(join(home, 'config', 'rulebook', 'tests', 'block-long-notes.md'), 'One.\nTwo.\n\n<!-- rulebook-expect global/block-long-notes -->\n')
  expect(await check(['--skip=agentic', ruleTest])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  write(ruleTest, 'One.\n<!-- rulebook-expect global/block-long-notes -->\n')
  expect((await check(['--skip=agentic', ruleTest])).stdout).toContain('This rulebook-expect comment expects global/block-long-notes to flag the whole file, and it does not.')
  write(ruleTest, '<!-- rulebook-expect global/block-long-notes -->\nOne.\n')
  expect((await check(['--skip=agentic', ruleTest])).stdout).toContain('This rulebook-expect comment expects global/block-long-notes to flag line 2, and it does not.')
})

test('a script rule reads the project root, so it can read any project file', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'require-changelog.ts'), "import { existsSync } from 'node:fs'\nimport { join } from 'node:path'\nexport default { description: 'Keep a CHANGELOG.md beside the code.', files: ['src/**'], create: (context) => { if (!existsSync(join(context.root, 'CHANGELOG.md'))) context.report({ node: context.sourceCode.ast }); return {} } }\n")
  expect((await edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const a = 1\n' })).refuse).toContain('1  error  app/require-changelog  Keep a CHANGELOG.md beside the code.')
  write(join(project, 'CHANGELOG.md'), '# Changelog\n')
  expect(await edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const a = 1\n' })).toEqual(NOTHING)
})

test('a rule finds each thread, person, and time a text draws on the Board, as cmod reads it', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'find-references.ts'), `import { defineRule, references } from '@cmodjs/rulebook'

export default defineRule({
  description: 'Name each reference.',
  message: '{{found}}',
  create(context) {
    context.sourceCode.lines.forEach((line, index) => {
      const found = references(line).map(({ kind, id, start, end }) => kind + ' ' + id + ' at ' + line.slice(start, end)).join(', ')
      if (found !== '') context.report({ loc: { start: { line: index + 1, column: 0 } }, data: { found } })
    })
    return {}
  },
})
`)
  const { refuse } = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '**due at @time:2026-12-25T13:34Z.**\nPart of @th_u433li6gtpsc.\nA bare th_u433li6gtpsc is text.\n' })
  expect(refuse).toContain('1  error  global/find-references  time 2026-12-25T13:34Z at @time:2026-12-25T13:34Z')
  expect(refuse).toContain('2  error  global/find-references  thread th_u433li6gtpsc at @th_u433li6gtpsc')
  expect(refuse).not.toContain('3  error')
})

test('a script rule with a key rulebook does not read fails to load and names the key', async () => {
  const rule = write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", severty: 'warn', create: () => ({}) }\n`)
  expect(await check(['--skip=agentic'])).toEqual({ code: 1, stdout: `${rule}: rulebook does not read the key "severty". It reads description, message, fix, files, roles, severity, runs, failurePolicy, metadata, matchConditions, create. The rule global/block-x checks nothing until it loads.\n\n0 errors, 0 warnings in 0 files\n`, stderr: '' })
})

test('a rule in each of the three kinds carries metadata that rulebook lists and never reads, and metadata that is not a map fails the rule', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-x.ts'), "export default { description: \"Don't write x.\", files: ['**/*.md'], metadata: { mode: 'propose', owner: { team: 'docs' } }, create: () => ({}) }\n")
  write(join(project, 'rules', 'block-y.yml'), 'description: Don\'t log.\nfiles: ["**/*.ts"]\nlanguage: typescript\nrule:\n  pattern: console.log($$$A)\nmetadata:\n  mode: build\n')
  const broken = write(join(project, 'rules', 'block-z.ts'), "export default { description: \"Don't write z.\", files: ['**/*.md'], metadata: 'propose', create: () => ({}) }\n")
  const { folders, failures } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { folders: { rules: { id: string; metadata: unknown }[] }[]; failures: string[] }
  expect(folders[0]?.rules.filter(({ id }) => id.startsWith('app/')).map(({ id, metadata }) => ({ id, metadata }))).toEqual([{ id: 'app/block-x', metadata: { mode: 'propose', owner: { team: 'docs' } } }, { id: 'app/block-y', metadata: { mode: 'build' } }])
  expect(failures).toEqual([`${broken}: metadata is a map of keys, such as { mode: "propose" }, that rulebook passes on and never reads. The rule app/block-z checks nothing until it loads.`])
})

test('a rule whose visitor names no node kind of any language fails to run and names what a visitor names', async () => {
  const rule = write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", create: () => ({ call_expresion: () => {} }) }\n`)
  write(join(project, 'CLAUDE.md'), 'Run it.\n')
  expect((await check(['--skip=agentic'])).stdout).toContain(`global/block-x  The rule did not run: ${rule}: create returns the visitor "call_expresion", which names no node. A visitor names Command or a node kind of typescript, tsx, javascript, html, css, php, python, bash, lua, json, yaml, toml, markdown, rust.`)
})

test("a rule reads a Markdown file's tree, so a prose rule can leave code blocks alone", async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", create: (context) => {
  const code = new Set(context.sourceCode.ast.findAll({ rule: { kind: 'fenced_code_block' } }).flatMap((block) => { const { start, end } = block.range(); return Array.from({ length: end.line - start.line + (end.column === 0 ? 0 : 1) }, (_, index) => start.line + 1 + index) }))
  context.sourceCode.lines.forEach((text, index) => { if (!code.has(index + 1) && text.includes('x')) context.report({ loc: { start: { line: index + 1, column: text.indexOf('x') } } }) })
  return {}
} }\n`)
  write(join(project, 'CLAUDE.md'), 'Run x.\n\n```sh\nrun x\n```\n\n  ~~~\n  x\n  ~~~\nAfter x.\n')
  expect((await check(['--skip=agentic'])).stdout).toBe("CLAUDE.md\n   1  error  global/block-x  Don't write x.\n      > Run x.\n  10  error  global/block-x  Don't write x.\n      > After x.\n\n2 errors, 0 warnings in 1 file\n")
})

test("a rule's node kind visitors run on each language's tree, so one rule finds a call in TypeScript, PHP, Python, and Rust and passes a string that names it", async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-sleep.ts'), `export default { description: "Don't sleep.", files: ['src/**'], create: (context) => {
  const check = (call) => { if (/sleep$/.test(call.text().split('(')[0])) context.report({ node: call }) }
  return { call_expression: check, call: check, function_call_expression: check, program: () => {} }
} }\n`)
  write(join(project, 'src', 'pay.ts'), "const label = 'sleep(1)'\nawait Bun.sleep(500)\n")
  write(join(project, 'src', 'Pay.php'), "<?php\n$label = 'sleep(1)';\nsleep(2);\n")
  write(join(project, 'src', 'pay.py'), "label = 'sleep(1)'\ntime.sleep(1)\n")
  write(join(project, 'src', 'pay.rs'), 'fn pay() {\n    let label = "sleep(1)";\n    thread::sleep(d);\n}\n')
  write(join(project, 'src', 'notes.txt'), 'sleep(1)\n')
  expect((await check(['--skip=agentic'])).stdout).toBe([
    "src/Pay.php\n  3  error  app/block-sleep  Don't sleep.\n     > sleep(2);",
    "src/pay.py\n  2  error  app/block-sleep  Don't sleep.\n     > time.sleep(1)",
    "src/pay.rs\n  3  error  app/block-sleep  Don't sleep.\n     > thread::sleep(d);",
    "src/pay.ts\n  2  error  app/block-sleep  Don't sleep.\n     > await Bun.sleep(500)",
    '4 errors, 0 warnings in 5 files\n',
  ].join('\n\n'))
})

test('a file with no extension parses in the language its shebang names, as GitHub Linguist picks it, so a script in bin/ meets its language rules', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-loops.ts'), `export default { description: "Don't loop.", files: ['bin/**'], create: (context) => ({ for_statement: (loop) => context.report({ node: loop }) }) }\n`)
  write(join(project, 'bin', 'test'), '#!/usr/bin/env bash\nfor file in *; do echo "$file"; done\n')
  write(join(project, 'bin', 'build'), '#!/bin/sh\nfor file in *; do echo "$file"; done\n')
  write(join(project, 'bin', 'report'), '#!/usr/bin/env -S python3.12 -u\nfor row in rows:\n    print(row)\n')
  write(join(project, 'bin', 'notes'), 'for file in *; do echo "$file"; done\n')
  expect((await check(['--skip=agentic'])).stdout).toBe([
    "bin/build\n  2  error  app/block-loops  Don't loop.\n     > for file in *; do echo \"$file\"; done",
    "bin/report\n  2  error  app/block-loops  Don't loop.\n     > for row in rows:",
    "bin/test\n  2  error  app/block-loops  Don't loop.\n     > for file in *; do echo \"$file\"; done",
    '3 errors, 0 warnings in 4 files\n',
  ].join('\n\n'))
})

test('a regex rule flags each line its regular expression matches', async () => {
  patternProject('block-todo', "description: Don't leave TODO.\nfiles: ['**/CLAUDE.md']\nregex: '\\bTODO\\b'\n")
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'One.\nTODO two.\nTODOS three.\n' })).refuse).toContain('  2  error  app/block-todo')
})

test('a pattern rule with only files refuses every agent write to them, and a full run leaves the files alone', async () => {
  patternProject('block-generated', "description: Change the generator, never its output.\nfiles: ['generated/**']\n")
  write(join(project, 'generated', 'api.ts'), 'export const a = 1\n')
  expect((await toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'generated', 'api.ts'), content: 'x\n' } }))?.refuse).toContain('app/block-generated')
  expect(await toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'src', 'api.ts'), content: 'x\n' } })).toEqual(NOTHING)
  expect((await check(['--skip=agentic'])).stdout).not.toContain('app/block-generated')
})

test('a full run proves each pattern rule against its valid and invalid examples, and names a valid command another rule refuses', async () => {
  const rule = patternProject('block-git-stash', "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\nvalid: ['git stash list', 'git status']\ninvalid: ['git stash pop']\n")
  expect(await check(['--skip=agentic', rule])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  write(rule, "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\nvalid: ['git stash list', 'git stash drop']\ninvalid: ['git status']\n")
  const run = await check(['--skip=agentic'])
  expect(run.code).toBe(1)
  expect(run.stdout).toContain('app/block-git-stash flags this valid example. Narrow the rule, or move the example to invalid.')
  expect(run.stdout).toContain('app/block-git-stash does not flag this invalid example. Widen the rule, or move the example to valid.')
  write(join(project, 'rules', 'block-git.yml'), "description: Never run git.\ncommand: git\n")
  write(rule, "description: Commit or branch instead of stashing.\ncommand: ['git stash', '!git stash list']\nvalid: ['git stash list']\n")
  expect((await check(['--skip=agentic', rule])).stdout).toContain('app/block-git refuses this valid example of app/block-git-stash, so the two rules contradict each other.')
})

test("a shared rule's examples are proven in the project that holds it, and each other project checks only that its own rules allow them", async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-stash.yml'), "description: Commit instead of stashing.\ncommand: git stash\nvalid: ['git stash list']\ninvalid: ['git status']\n")
  expect((await check(['--skip=agentic'])).stdout).not.toContain('git stash list')
  patternProject('block-git', "description: Never run git.\ncommand: git\n")
  const { stdout } = await check(['--skip=agentic'])
  expect(stdout).toContain('app/block-git refuses this valid example of global/block-stash, so the two rules contradict each other.')
  expect(stdout).not.toContain('global/block-stash flags this valid example')
})

test('a rule that visits no node of a file runs without a syntax tree of it', async () => {
  const unparsed = (visitors: string) => `export default { description: 'Read lines.', files: ['src/**'], create: ({ sourceCode, report }) => { Object.defineProperty(sourceCode, 'ast', { get: () => { throw new Error('parsed') } }); report({ loc: { start: { line: 1, column: 0 } } }); return ${visitors} } }\n`
  patternProject('block-git', "description: Never run git.\ncommand: git\n")
  write(join(project, 'src', 'api.ts'), 'export const a = 1\n')
  for (const visitors of ['{}', '{ Command() {} }', '{ function_call_expression() {} }']) {
    write(join(project, 'rules', 'read-lines.ts'), unparsed(visitors))
    const { stdout } = await check(['--skip=agentic', 'src/api.ts'])
    expect(stdout).toContain('app/read-lines')
    expect(stdout).not.toContain('did not run')
  }
})

test('a finding quotes at most the first 500 characters of its line', async () => {
  patternProject('block-todo', "description: Finish it.\nfiles: ['src/**']\nregex: TODO\n")
  write(join(project, 'src', 'data.json'), `TODO${'x'.repeat(600)}\n`)
  expect((await check(['--skip=agentic', 'src/data.json'])).stdout).toContain(`> TODO${'x'.repeat(496)}…\n`)
})

test("a rule names what it found in its message and its fix, and a name it gave no data stays as written", async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't leave sessions running.", message: 'These still run: {{ sessions }}. {{unknown}}', fix: 'end {{sessions}}', create: ({ sourceCode, report }) => { report({ node: sourceCode.ast, data: { sessions: 'one, two' } }); return {} } }\n`)
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Run it.\n' })).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-x  These still run: one, two. {{unknown}}\n     > Run it.\n     fix: end one, two')
})
