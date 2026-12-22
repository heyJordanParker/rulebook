# A turn-end refusal names each session to end

## Problem
`require-ended-sessions-at-turn-end` knows which of your sessions finished and tells you none of them. Its message is one fixed sentence, so the agent has to search for them. One agent reported that nothing was running while 27 sessions ran. The cause is in rulebook: `context.report` takes only a node or a line, so no script rule can put what it found into its message.

## Requirements and shapes
R1 the refusal names each finished session by id and title. R2 the fix names each id. R3 a rule keeps one message. R4 the check stays under 350 ms.
- A: `report` takes `data`, which fills `{{ name }}` in the message and the fix. R1 to R4 pass. Selected.
- B: `report` takes its own whole message. Fails R3.
- C: the rule prints the sessions in a log. Fails R1.

Boundaries: no other rule's message changes.

## Modules
- rulebook, the repository root: its Public API gains `data` on `Problem`.
  - Capabilities: one line in `Capabilities.md` at rulebook's root. `syntax-errors.md` adds the file in the same release.
  - Depends on: `@cmodjs/core`, as today.
- dotfiles, `packages/rulebook`: Public API unchanged.
  - Capabilities: one line in `packages/rulebook/Capabilities.md`, a new file that lists what the folder's rules do for an agent, written with /capabilities and imported by a new `packages/rulebook/CLAUDE.md`.
  - Depends on: rulebook, at the version that ships `data`.

Overlaps: none. rulebook fills the message, and the rule supplies the names.

## Capability changes
`rulebook/Capabilities.md`:
```diff
+ - A rule author can name what a rule found in its message and its fix.
```
`dotfiles/packages/rulebook/Capabilities.md`:
```diff
+ - An agent can read which finished sessions to end, by id and title, when its turn end is refused.
```

## UX changes
No screen changes. The refusal an agent reads will be:
```
These sessions you started have answered, still run, and hold no Board task:
<id> "PHP# engine lane builder", <id> "parser tests".
fix: cmod sessions end <id> && cmod sessions end <id>
```

## Precedent
ESLint's message placeholders: `context.report({ node, data: { name } })` fills `{{ name }}`, and a placeholder with no data stays as written. One deviation: rulebook fills `fix` the same way, because ESLint has no fix text.

## Architecture
- `engine/src/api.ts`: `Problem` gains `readonly data?: Readonly<Record<string, string>>`.
- `engine/src/rules.ts` and `engine/src/check.ts`: a finding carries its filled message and fix.
- `docs/rules.md` and `skills/write-rule/SKILL.md`: one line and one example.
- rulebook releases first. Then rulebook files an ask for dotfiles' orchestrator, who lands the rule, its test, and its Capabilities line, because an older engine would show `{{ sessions }}` as text. This thread waits on that ask and closes after it.

## Verification
- `bun test` in rulebook's root, with one new test that fails today: a rule reports two names, and the refusal and its fix hold both.
- dotfiles' `packages/rulebook/tests/ended-sessions.sh`, with a stub `cmod` that lists two finished children.
- `cmod sessions list --running --json` takes 170 ms today, and the Plan adds no second call.

## Done when
- A parent with two finished children is refused with both ids and both titles, and the fix holds both ids.
- The ended-sessions test in dotfiles still passes.
- The rule's whole check stays under 350 ms.
- Each Capability line above is in the file named above it.
