# rulebook

rulebook is the program and Claude Code mod that checks every file, reply, command, and commit against a project's rules and linters before it lands.

## Public API

- `@cmodjs/rulebook`: `defineConfig`, `defineRule`, `recommended`, `references`, and the types a config or a rule is written with.
- `rulebook check`: the findings of files, a commit, or text on stdin, and the time each rule, linter, and step took, as text or JSON.
- `rulebook inspect rules`: the rules on in each folder, with the files they cover, as JSON.
- `rulebook init`: a project's config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow.
- `rulebook/Rules`: the rules a mod turns on for its sessions, through cmod.
- `rulebook/Results`: the results of the session's last `/rulebook` run, through cmod.
- `/rulebook:write-rule`: the steps an agent follows to write a rule.

## Depends on

- [cmod](https://github.com/heyJordanParker/cmod): the mod runtime, the Board's writes, and `parseShell`, all from `@cmodjs/core`.
