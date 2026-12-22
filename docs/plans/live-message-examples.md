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
No screen changes. Two config errors will name a live example: `such as "slack"` and `such as "mcp__claude_ai_Slack__slack_send_message"`.

## Precedent
ESLint's documentation, whose examples each run as written. No deviation.

## Architecture
Text only. No check, type, or path changes.
- A tool example becomes `mcp__claude_ai_Slack__slack_send_message`, checked as `@slack`.
- A message example becomes `@board/**`, and `@inbox/<id>.md` becomes `@board/<channel>/<thread>.md`.
- The rule that a mod's own channel `<mod>:<path>` is checked as `@<mod>/<path>/<thread>.md` stays, without the inbox as its example.
- Files: `README.md`, `docs/commands.md`, `docs/configuration.md`, `docs/rules.md`, `skills/write-rule/SKILL.md`, `.claude/CLAUDE.md`, and the error texts in `engine/src/config.ts` and `engine/src/questions.ts`.
- The tests keep `inbox` as a made-up message name, because they prove any name works. CHANGELOG entries stay as history.

## Verification
- `git grep -i inbox` outside `CHANGELOG.md`, `docs/plans`, and the tests finds nothing.
- With `messages: { slack: { tools: ['mcp__claude_ai_Slack__slack_send_message'] } }` and a rule on `@slack`, `rulebook hook PreToolUse` denies a call that breaks the rule with `Slack refused.`
- `rulebook check --stdin-file-path=@board/deploys/new.md` prints `Board refused.` and exits 1.
- `bun test` in the root passes, and `skills/write-rule/SKILL.md` stays under 10,000 characters.

## Done when
- Each example a rule author can copy names a tool or a message that exists, shown by the `git grep` above.
- A rule written from the examples refuses a call, shown by the two refusals above.
