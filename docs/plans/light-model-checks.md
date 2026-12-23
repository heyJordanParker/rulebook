# Every model check on the computer shares one limit

## Problem
Jordan wants "5 gigs of ram or 200% CPU" gone from the Mac that runs every session (#th_xgqydsaojyaz). Model checks are part of that load. `rulebook check` starts one Claude Code for each agentic rule and file, all at once, and each loads every plugin and mod. A whole check starts one for each `CLAUDE.md`: 19 in cmod and 60 in the largest project. An agent's edit starts none, because the only agentic rule in the global config, `require-true-facts`, is `runs: manual`.

**Where the 12 at 13:16Z on 12-22 came from: several runs side by side.** An agent checked every project before a shared rule change, 3 projects at a time. At that moment the largest project's run (13:13:35 to 13:21:44) and a second project's (from 13:14:21) were going, beside one of rulebook or totalrecall, and a separate check of that second project ended at 13:15:48. The largest project is the only one with many `CLAUDE.md` files. The process list doesn't say which run owned each session.

**How often runs overlap,** from every Claude Code transcript on this Mac over three days: 94 whole-project check commands, and 18 of them started while another was going, up to 4 at once. 4 commands also ran 3 to 5 projects in parallel inside themselves, and each counts once here. So a limit inside one run misses the real case.

## rulebook, the repository root
### Capabilities
No line changes:
- An agent can read every rule that covers a file before it writes that file.
- An agent can have its write refused, with the line it broke, before the file changes.
- An agent can have its final reply refused, so it writes the reply again.
- An agent can have a shell command, a tool call, or a Board post refused before it runs.
- An agent can have its write or commit refused when the rule file it holds has a syntax error.
- A developer can have a commit refused for an error the commit adds.
- A developer can check a whole project, or only the files they name.
- A developer can run a project's own linters through the same check as its rules.
- A developer can fail a pull request that weakens a rule without a reason.
- A developer can let one refused call through once.
- A developer can see how often each rule fired.
- A developer can use the same rules in every agent harness rulebook hooks.
- A rule author can write a rule as a pattern, a script, or a check an agent runs.
- A rule author can turn a rule on for one folder, one project, or every project.
- A rule author can name what a rule found in its message and its fix.
- A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
- A mod author can set which rules check each session.
### Precedent
GNU parallel's `sem --id <name> -j 50%`: one named counting semaphore for the whole computer, that every caller takes a slot from, sized as a share of its cores. ESLint's `--concurrency auto` picks the same size, `availableParallelism() >> 1`, but limits only its own run, so it doesn't fit this Problem.
Two deviations:
- The operating system frees a slot when its holder dies, so a killed check never leaves one taken.
- There is no flag. The slots belong to the computer, so one run's flag would change every other run's share.

Claude Code's headless docs advise `--bare` for scripted calls, which skips hooks, plugins, and MCP servers. One deviation: `--bare` ignores a claude.ai login, so rulebook turns the same parts off one by one.
### API changes
none
### Depends on
`@cmodjs/core`, as today.

## Overlaps
none

## UX changes
No screen changes. `--skip=agentic` still leaves the model checks out.

## Architecture
### Measurements
The real rule with its own model, Sonnet, on six of cmod's `CLAUDE.md` files. One run each at a load of 74 to 144, so the times are rough:

| Start | At once | All six | Memory at peak | Processor time |
|---|---|---|---|---|
| today | 6 | 51 s | 1,313 MB | 20.5 s |
| light | 6 | 59 s | 1,135 MB | 18.1 s |
| light | 2 | 105 s | 543 MB | 23.2 s |

- **The limit does most of the work.** The light start saves 14% of the memory here. Its larger gain is processes: one git per check instead of nine, and no ssh or login shell, counted on a one-line Haiku check.
- **Why half the cores, 6 here:** six light checks use 1.1 GB and about a third of one core, about a fifth of the 5 GB Jordan named, and that stays the most however many projects are checked.
- **Why not 2:** it saves 0.6 GB and takes 1.8 times as long.
- **What it costs:** at the measured pace, the largest project's 60 checks take about 10 minutes with 6 slots and about 18 with 2. Its whole check took 489 s and 467 s today, with other runs beside it. So that check gets about 2 minutes longer, and a before-and-after pair about 4. Projects with 6 files or fewer don't wait when they run alone.
- **500 MB is dropped.** It came from the ask, with no reason given, and two checks of the real rule already pass it.

### Changes
`engine/src/agent.ts`:
- `--settings` gains `enabledPlugins`, with every plugin that the user, project, and local settings enable set to `false`. A rule whose `agent` is `<plugin>:<agent>` keeps that plugin. The settings files still load, because they hold the user's gateway, permissions, and agents, and the project's `CLAUDE.md`.
- `--strict-mcp-config` is added, unless the rule's `allowed-tools` names an `mcp__` tool.
- The child gets `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, and `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL`.

`engine/src/slots.ts`, new:
- `withSlot(run)` takes one of `max(1, availableParallelism() >> 1)` slots, runs, and frees it. A slot is a SQLite file in rulebook's state folder, held by an open `BEGIN EXCLUSIVE`. Tested: a second connection is refused in the same process and from another one, and gets the slot after the holder is killed with `kill -9`.
- A check with no free slot tries again every 250 ms, as `sem` retries.

`engine/src/check.ts`:
- A whole check, a named-file check, and a commit check take a slot for each Claude Code session. A rule's `timeout` starts when its session has its slot, so waiting never fails a check.
- An agent's edit takes no slot and keeps today's shared deadline, so it is never held behind another project's check. No rule in the global config starts a model on an edit today.
- `docs/rules.md` says both.

Rejected:
- A queue inside one run: 18 of 94 runs overlapped another.
- Leaving the user settings out: 11 MB lighter, and it drops the user's gateway, permissions, and agents.
- One Claude Code with a subagent per file: a model then decides which files get checked, so a rule can lose its check.

## Verification
- **The limit, across runs:** an engine test starts two `rulebook check` processes at once, each with 12 files and a fake `claude` that logs its start and end. The most running together is the slot count. It fails today with 24, and would fail with a limit inside one run.
- **A killed run:** the test kills one of the two with `kill -9`, and the other still answers for all 12 files.
- **The timeout:** a rule whose timeout is longer than one session and shorter than the wait passes on every file.
- **The start:** a test reads the arguments. Every enabled plugin is `false`, and a rule with `agent: <plugin>:<agent>` keeps its plugin.
- **The real program:** `rulebook check` runs in cmod and the largest project at the same time, sampled every second.
- **The answers:** `require-true-facts` flags one planted false Fact 3 times of 3, before and after.

## Done when
- With cmod and the largest project checked at the same time on this Mac, at most 6 model checks run at once and use under 1.5 GB together, shown by the sampled run. 1.5 GB is the measured 1.1 GB plus room for longer files.
- Those checks start no ssh and no login shell, and one git each, shown by the same run.
- Every `CLAUDE.md` in both projects gets its answer, and the planted false Fact is flagged.
