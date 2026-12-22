# A check that asks a model starts little and runs two at a time

## Problem
`rulebook check` starts one Claude Code for each agentic rule and file, all at once, and each one loads every plugin and mod of the user. On 12-22, 12 ran together on a 12-core Mac, using 2.4 GB. No agent's edit starts them: the only agentic rule in the global config, `require-true-facts`, is `runs: manual`, so a check of a project starts one for each `CLAUDE.md`. cmod has 19 and dent has 60.

Measured with rulebook's own `runAgentic`, one Haiku check, on the Mac at a load of 115 to 180. The programs were counted through wrappers on `PATH`:

| Start | Memory | git | Time |
|---|---|---|---|
| today | 200 MB | 9 | 14.5 to 15.8 s |
| user's plugins off, no MCP servers, no background traffic | 182 MB | 1 | 8.4 s |
| user settings left out, the rest the same | 171 MB | 1 | 6.4 s |
| three at once, user settings left out | 522 MB | 3 | 7.6 s |

One run each, so the times are rough. The second row is the start this Plan picks. Two of them at once used 355, 368, and 370 MB in three runs, and gave the right answer 6 times of 6. No lighter start ran ssh or a login shell. The git that stays is Claude Code's own `git ls-files`, which looks for a tracked settings file.

## Modules
- rulebook, the repository root: no change to `Module.md`.
  - Capabilities: none new. The rules that ask a model keep checking every file they cover.
  - Depends on: `@cmodjs/core`, as today.

Overlaps: none.

## Capability changes
none

## UX changes
No screen changes. A `rulebook check` of a project with many `CLAUDE.md` files takes longer, because its model checks take turns. `--skip=agentic` still leaves them out.

## Precedent
- ESLint's `--concurrency` caps its workers instead of starting one per file.
- Claude Code's headless docs advise a start without the user's hooks, plugins, and MCP servers for scripted calls, with `--bare`. One deviation: `--bare` ignores a claude.ai login, so rulebook turns the same parts off one by one.

## Architecture
`engine/src/agent.ts`:
- `--settings` gains `enabledPlugins`, with every plugin that the user, project, and local settings enable set to `false`. A rule whose `agent` is `<plugin>:<agent>` keeps that plugin. The settings files still load, because they hold the user's gateway, permissions, and agents, and the project's `CLAUDE.md`.
- `--strict-mcp-config` is added, unless the rule's `allowed-tools` names an `mcp__` tool.
- The child gets `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, and `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL`.

`engine/src/check.ts`:
- One queue per engine lets 2 Claude Code sessions run at once. Three measured over 500 MB.
- A rule's `timeout` starts when its session starts, so a check that waits its turn never fails for waiting. An agent's edit keeps today's shared deadline and skips the queue, so an edit is never held longer than now.
- `docs/rules.md` says both.

Rejected:
- Leaving the user settings out. It is lighter by 11 MB, and drops a user's gateway, permissions, and agents.
- One Claude Code that starts a subagent per file. It is one process, but a model then decides which files get checked, so a rule can lose its check.

The queue holds for one `rulebook check`. Two agents that each check a project at the same moment run 2 each.

## Verification
- An engine test with a fake `claude` checks 12 files at once and records the most that ran together: 12 today, 2 after. Every file gets its answer.
- An engine test gives the rule a timeout longer than one session and shorter than the queue. Every check passes, where a deadline that starts at once fails them.
- An engine test reads the arguments: enabled plugins are `false`, and a rule with `agent: <plugin>:<agent>` keeps its plugin.
- With the real `claude`, 12 checks run through the wrappers: no ssh and no login shell, under 500 MB together, and one git per check.
- `require-true-facts` on a `CLAUDE.md` with one planted false Fact flags it 3 times of 3, before and after.

## Done when
- With 12 checks asked for at once, they start no ssh and no login shell, and use under 500 MB together, shown by the measured run.
- Each check starts one git, Claude Code's own, instead of nine.
- No rule loses its check, shown by the planted false Fact and by an answer for each of the 12 files.
