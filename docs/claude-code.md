# Claude Code mod

The mod asks the same rulebook server that `rulebook hook` asks, over its Unix socket, so a Claude Code session with the mod and a harness hooked with `rulebook init` get the same answers. It starts no program per call: cmod runs one `rulebook __run_server` for every session, and each call costs the server's answer alone.

| Claude Code event | What the mod asks the server |
| --- | --- |
| Session start, compaction, subagent start, and each read | Nothing. It shows the rules from its listing. |
| A write, a shell command, or a call a message's `tools` match | `call`, the question `rulebook hook PreToolUse` asks |
| Each tool result | `record`, with whether the call passed and its output |
| The main agent's turn end | `stop`, with the turn's last reply |
| The rules listing, once per session and again after a rule changes. A finished call never waits for it | `rules`, the question `rulebook inspect rules` asks |

`RULEBOOK=0` in the session's environment turns every check off, as it turns off `rulebook hook`.

A refusal refuses the call, an `ask` makes Claude Code ask you before the call runs, and a note reaches the agent beside the result. A linter, or a rule whose `failurePolicy` is `ignore`, that did not run goes to the Log in cmod's Settings as a warning, with no toast. A rule whose `failurePolicy` is `fail` refuses the call instead. A check that fails, such as on a config that does not load, shows an error toast, and the call goes through unchecked. A turn end refused once ends the next time, and a rewrite that still breaks a rule goes to the Log as a warning.

## Agents read the rules first

Every agent reads each rule's description before it can break it. A rule whose `files` cover every file (`**`) or a message (a glob that starts with `@`, such as `@reply`) reaches the agent as its session starts, after each compaction, and as each subagent starts:

```text
- Don't write em dashes.
```

A rule for some files, and a rule with no `files`, which covers every Prompt, reaches the agent with its first read or write of a file it covers:

```text
Rules for docs/CLAUDE.md:
- Don't state a Fact the code contradicts.
```

An agent reads each description once, until its context compacts. The mod loads the rules once per session with the `rules` question, which lists the rules of each folder that holds a `rulebook.config.ts`, and again at the session's next check after a rulebook config or rule file it lists changes, so a session that sits idle runs nothing. The mod shows each file the rules of its nearest folder in that list, and the session start shows the rules of the session's own folder.

A rule with `roles` reaches and checks only a session whose agent holds one of them. The mod reads the session's roles from cmod's `sessions.current.roles` and sends their names as `roles` with each call, reply, and Board post it checks.

## Other mods take part in each check

The rulebook mod provides the cmod interface `rulebook/Rules` in each session. Another mod in the session lists the rules of a folder that check the session with `rules(folder)`, each with its `id`, `description`, `severity`, and `metadata`. Before the mod checks an agent's write, tool call, or reply, it asks each `beforeCheck` listener, and a listener answers rule settings the way a config's `rules` does. The mod sends the merged answers as the hook input's `rules`, and rulebook merges them over the configs, as a later config wins, for that one check. A commit and `rulebook check` ask nobody.

```ts
for (const rulebook of await providers('rulebook/Rules'))
  rulebook.beforeCheck(({ task, rules }) => ({
    rules: Object.fromEntries(rules.filter(({ metadata }) => metadata.mode !== undefined && metadata.mode !== modeOf(task)).map(({ id }) => [id, 'off'])),
  }), { timeoutMs: 1000 })
```

Each check names its `path`, the `session`, and for a subagent its `task` and `agentType`, the `tool` it calls, and the `rules` of the path's folder. `types/index.d.ts` types the interface.

## Other mods read the results of a run

The mod provides the cmod interface `rulebook/Results` in each session, so another mod in the session can draw the last `/rulebook` run. `results()` answers one of four:

| `status` | What it holds |
| --- | --- |
| `idle` | Nothing. No run started yet. |
| `running` | The `files` you named. An empty list means every Prompt in the project. |
| `done` | `reports`, one per file, with its `path`, its `findings`, and in `failures` each `rule` that did not run with its `reason`. The `failures` beside `reports` hold what failed for the whole run. |
| `failed` | The `error`. |

`Change` carries no data, so call `results()` again after it:

```ts
for (const rulebook of await providers('rulebook/Results'))
  rulebook.onChange(async () => draw(await rulebook.results()))
```

A short run can end before a listener reads `running`. To open a view as a run starts, listen for the command with `commands.onRun({ name: 'rulebook' }, open)`. A program outside the session runs `rulebook check --reporter=json`, which prints the same `reports` and `failures`.
