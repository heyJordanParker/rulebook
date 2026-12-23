# Results for other mods

## Problem

Jordan runs `/rulebook` in Claude Code and reads the findings in the Sidebar, in a view the rulebook mod draws with cmod's `mod.views.add`. How often he does is unknown. He needs it for good.

cmod deletes `mod.views.add`. After that nothing shows him the findings, because the run's results stay in the rulebook mod's own memory and no other mod can read them. cmod-claude-code will draw them, as it draws Accounts from oneclaude's data, and needs them served first.

Source: Jordan, in #th_tjel3u2ojqvt-2o00pj: "we're deleting ui from cmod; mods can have their own UI if they want". He approved the Proposal that followed in #th_tjel3u2ojqvt-2o6ypj.

## rulebook

### Capabilities

Every line of `Capabilities.md` stays, and one joins the mod author's:

```diff
  A mod author can set which rules check each session.
+ A mod author can read the results of a `/rulebook` run, and hear when they change.
```

### Precedent

ESLint, as `Precedent.md` says. Its Node.js API gives an editor the results of a run as data, one per file, and the editor draws them. ESLint returns them once, to the caller that started the run. Here a person starts the run and another mod reads it, so this is one new deviation:

```diff
+ - Deviation: another mod hears when a run's results change <- A mod author can read the results of a `/rulebook` run, and hear when they change.
```

### API changes

`Module.md` gains one line:

```diff
  - `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
+ - `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
```

`types/index.d.ts` gains the interface:

```ts
'rulebook/Results': {
  methods: { results(): RulebookResults }
  events: { Change: Record<string, never> }
}
```

`RulebookResults` is the shape the mod already keeps, one of four:

```ts
| { status: 'idle' }
| { status: 'running'; files: readonly string[] }
| { status: 'done'; reports: readonly RulebookReport[]; failures: readonly string[] }
| { status: 'failed'; error: string }
```

- `files` holds the files the person named. An empty list means every Prompt in the project.
- `reports` holds one report per checked file: its `path`, its `findings`, each with `rule`, `line`, `level`, and `message`, and its `failures`, each a `rule` that did not run with its `reason`.
- `failures` beside `reports` holds what failed for the whole run, such as a rule file that did not load.

`Change` carries no data, as `oneclaude/Filters` tells it. The listener calls `results()` again, so there is one way to read them.

### Depends on

- cmod, for `provide`, as today

## Overlaps

none. rulebook owns the run and its results. cmod-claude-code owns how Claude Code shows them.

## UX changes

none. `/rulebook` opens rulebook's own view as today.

## Architecture

1. It copies ESLint alone, whose results are data that an editor draws. The interface has the form cmod gives every mod.
2. ESLint still holds for the whole Module, with the one deviation above.
3. The work needs one fact, stored once: the results of the session's last run. Counts, and which files to show, are worked out by the mod that draws them.
4. Today's Architecture supports that. The mod already keeps the fact in one place, `run` in its memory.

**The types.** `RulebookResults`, `RulebookReport`, and `RulebookFinding` move from `src/state.ts` to `types/index.d.ts`. `src/state.ts` and the view import them, so each has one definition.

**The mod.** It provides `rulebook/Results` beside `rulebook/Rules`. One function stores a run's new state and then tells `Change`. The three places that store it today call that function: the start, the end, and the failure of a run. A listener that reads on `Change` therefore gets the new state. A run that ends after a later one started stores nothing, so the results are always the last run's.

**Why not `rulebook check --reporter=json`.** It prints the same `reports` and `failures` to any program, but a mod that runs it checks the files a second time and never hears the run the person started. A program outside the session keeps using it.

**Who can read it.** A mod in the same session, which is where cmod-claude-code runs. cmod serves a session's own interface to that session alone, as with `rulebook/Rules`.

**The view goes later, in a thread of its own.** rulebook deletes `src/views/results.tsx` once a released cmod-claude-code draws the results. Until then both exist. From then on, `/rulebook` stays rulebook's command and only starts the run. cmod-claude-code opens its view when the person runs it, with cmod's `commands.onRun({ name: 'rulebook' })`, as it opens Accounts on `/accounts`. It never opens on `running`, because a short run can be `done` before a listener reads. The command stores `running` before it returns, so the view opens on this run's state. `results()` and `Change` only fill the view.

## Verification

- `bun test tests/mod.test.ts -t results` passes. A second mod reads `idle`, hears `Change`, and reads `running` with the named files, then `done` with each finding, each rule that did not run, and the run's failures. For a run that fails, it reads `failed` with the error.
- `bun test tests/mod.test.ts` passes whole, so rulebook's own view still lists every finding.
- Before the release, a real session on this checkout runs `/rulebook` on one file that breaks a rule, beside a scratch mod that logs what it reads on each `Change`. The log shows `running`, then `done` with the finding.

## Done when

- On a test session, another mod reads the status, the files, each file's findings, each rule that did not run with its reason, and the error of a failed run, and hears each change.
- `/rulebook` still opens rulebook's own view with the same findings.

## Revisions

1. The first design.
2. cmod-claude-code opens its view when the person runs `/rulebook`, not when a run becomes `running`, because a short run can end first. The build is the same.
