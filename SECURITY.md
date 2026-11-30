# Security Policy

## Scope

rulebook runs as a local program that agent harnesses, git hooks, and CI call, and as a Claude Code mod. These parts matter most:

- Shell command parsing, where a refused command could pass a `command` rule or a `@command` script rule (`engine/src/rules.ts`, `parseShell` of `@cmodjs/core`)
- File write checks, where a write could reach a covered file unchecked (`engine/src/edit.ts`)
- Hook payload handling and failing open (`cli/src/hook/`)
- Approvals, which let one refused call through (`engine/src/state.ts`, `rulebook/no-self-approval` in `engine/src/builtins.ts`)
- The release builds and their checksums (`.github/workflows/release.yml`, `Formula/rulebook.rb`, `scripts/update-formula.sh`)

A `rulebook.config.ts` and a `.ts` rule are code that rulebook runs, as ESLint runs its configs, so a project's configs are trusted like its build scripts.

## Reporting a Vulnerability

Do not open a public issue. Report it privately through GitHub's Security Advisories, from "Report a vulnerability" on the repository's Security tab.

Include:

- the affected rule kind, command, or harness
- the smallest reproduction, such as the rule file and the command or write that passes it
- what you expected and what happened

## Supported Versions

Only the newest release gets security fixes.
