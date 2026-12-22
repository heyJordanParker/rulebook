# Every message example names something that exists

## Problem
A rule author learns messages from examples that name the inbox mod: its tool pattern `mcp__inbox__*`, its `@inbox/**` messages, and its `Inbox refused.` refusal. That mod is retired, so a rule or a config copied from an example checks nothing, and nothing says so. Source: the Board ask that followed the mod's removal.

## Modules
- rulebook, the repository root: no change to `Module.md`.
  - Capabilities: "An agent can have a shell command, a tool call, or a Board post refused before it runs."
  - Depends on: `@cmodjs/core`, as today.

Overlaps: none.

## Capability changes
none

## UX changes
No screen changes. Two config errors will name a live example: `such as "fetch"` and `such as "WebFetch"`.

## Precedent
The rulebook config in daily use, which names messages on tools built into Claude Code: `spawn` on `Agent`, `mail` on `SendMessage`, and `monitor` on `Monitor`. The docs copy that with `fetch: { tools: ['WebFetch'] }`, which needs no mod, plugin, or connector. One deviation: the tool is one that config does not name, because rulebook checks a call under the first message that matches its tool, so a second name on `Agent` checks nothing.

## Architecture
Text only. No check, type, or path changes.
- The tool example becomes `fetch: { tools: ['WebFetch'] }`, checked as `@fetch`.
- `docs/configuration.md` gains one sentence: a call is checked under the first message that matches its tool, the global config's messages first.
- In every `files` list and `--stdin-file-path` example, `@inbox/**` and `@inbox/<id>.md` become `@fetch`.
- The rule that a mod's own channel `<mod>:<path>` is checked as `@<mod>/<path>/<thread>.md` stays, without the inbox as its example.
- Files: `README.md`, `docs/commands.md`, `docs/configuration.md`, `docs/rules.md`, `skills/write-rule/SKILL.md`, `.claude/CLAUDE.md`, and the error texts in `engine/src/config.ts` and `engine/src/questions.ts`.
- The tests keep `inbox` as a made-up message name, because they prove any name works. CHANGELOG entries stay as history.

## Verification
- A real Claude Code session in a scratch project whose config holds the documented `messages` line, with one rule on `@fetch`, calls WebFetch. rulebook refuses the call with `Fetch refused.`
- The same session and rule with today's documented line, `tools: ['mcp__inbox__*']`, fetches the page. This check fails on the old example and passes on the new one.
- `git grep -i inbox` outside `CHANGELOG.md`, `docs/plans`, and the tests finds nothing.
- `bun test` in the root passes, and `skills/write-rule/SKILL.md` stays under 10,000 characters.

## Done when
- Each example a rule author can copy names a tool or a message that exists, shown by the real session's refused WebFetch.
- A rule written from the examples refuses a call, shown by the same refusal, and by the old example's call going through.
