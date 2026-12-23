# Capabilities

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
- A rule author can turn a rule on for only the agents that hold a role.
- A rule author can name what a rule found in its message and its fix.
- A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
- A mod author can set which rules check each session.
