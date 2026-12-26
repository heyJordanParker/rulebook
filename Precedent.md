# Precedent

rulebook copies ESLint: https://eslint.org/docs/latest/

- Deviation: a rule also checks a reply, a shell command, a tool call, and a Board post, each a file named with `@` <- An agent can have its final reply refused, so it writes the reply again.
- Deviation: an agent reads each rule's description before it writes <- An agent can read every rule that covers a file before it writes that file.
- Deviation: a rule is also a pattern file or a Markdown check an agent runs <- A rule author can write a rule as a pattern, a script, or a check an agent runs.
- Deviation: a rule also names the `roles` it checks, beside its `files` <- A rule author can turn a rule on for only the agents that hold a role.
- Deviation: a person lets one refused call through with `rulebook approve` <- A developer can let one refused call through once.
- Deviation: the checker of JavaScript and TypeScript comes with rulebook, where ESLint loads the parser a project installed <- A developer can have JavaScript and TypeScript checked for types, mistakes, and format, with no other checker to install.
- Deviation: the table of slow rules shows processor time and waits, where ESLint reads the clock <- A developer can see how long each check takes.
- Deviation: another mod hears when a run's results change <- A mod author can read the results of a `/rulebook` run, and hear when they change.
