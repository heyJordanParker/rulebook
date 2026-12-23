# Rules per role

## Problem

Jordan runs about 30 agents, and wants each kind of agent to have its own rules. Today every rule runs for every session. A rule for builders only has to list agent names in its own code, and each new agent means an edit to that code.

He needs it every day, for good. The checks planned in #th_ma4wwm3t6qgu wait on it: a builder refused a push to production, a manager refused an edit in another project, and an analyst refused every write. Until then nothing refuses those calls by role.

cmod already gives each session its roles. rulebook does not read them.

Source: Jordan, in the plan he approved in #th_b63knez6ij4m-ikf: "rulebook will then support PER role rules" and "I want agents to be CLASSIFIED in some SENSIBLE way & for us to have different rules based on that."

## rulebook

### Capabilities

```diff
  An agent can read every rule that covers a file before it writes that file.
  An agent can have its write refused, with the line it broke, before the file changes.
  An agent can have its final reply refused, so it writes the reply again.
  An agent can have a shell command, a tool call, or a Board post refused before it runs.
  An agent can have its write or commit refused when the rule file it holds has a syntax error.
  A developer can have a commit refused for an error the commit adds.
  A developer can check a whole project, or only the files they name.
  A developer can run a project's own linters through the same check as its rules.
```

```diff
  A developer can fail a pull request that weakens a rule without a reason.
  A developer can let one refused call through once.
  A developer can see how often each rule fired.
  A developer can use the same rules in every agent harness rulebook hooks.
  A rule author can write a rule as a pattern, a script, or a check an agent runs.
  A rule author can turn a rule on for one folder, one project, or every project.
+ A rule author can turn a rule on for only the agents that hold a role.
```

```diff
  A rule author can name what a rule found in its message and its fix.
  A rule author can prove a rule with the examples it must flag and the ones it must leave alone.
  A mod author can set which rules check each session.
```

### Precedent

ESLint, as `Precedent.md` says. A rule's `roles` sits beside its `files` and works as `files` does: a list, where one match is enough, and no list means everyone. ESLint has no agents, so this is one new deviation:

```diff
+ - Deviation: a rule also names the `roles` it checks, beside its `files` <- A rule author can turn a rule on for only the agents that hold a role.
```

### API changes

`Module.md` keeps its lines, because `defineRule` is already there. A rule gains one optional key in all three kinds of rule file:

```diff
  export default defineRule({
    files: ['@command'],
+   roles: ['builder'],
    create(context) { ... },
  })
```

`rulebook/Rules` answers a mod only the rules that check its session.

### Depends on

- cmod 29.0.0 or later, which added `session.roles`

## Overlaps

A role file's `permissions` in cmod can already refuse a tool or a command by name. It keeps that. rulebook owns every check that has to look further, such as at the folder a command runs in.

cmod owns which roles exist and who holds them. rulebook stores neither.

## UX changes

none

## Architecture

1. It copies ESLint alone. The role names come from cmod.
2. ESLint still holds for the whole Module, with the one deviation above.
3. The work needs two facts, each stored once: a rule's roles, in the rule file, and an agent's roles, in its agent file, which cmod reads. Whether a rule runs is worked out from the two.
4. Today's Architecture supports that. The engine already decides which rules cover a file in one function, `covers` in `engine/src/check.ts`. The mod already sends the engine what it knows about each call.

**The engine.** The rule loader reads `roles` as a list of names or a comma-separated string, as it reads `files`. The `call`, `text`, and `stop` questions take the caller's `roles`. A rule with `roles` is left out unless the caller holds one of them. The `rules` question lists each rule's `roles`.

**The mod.** It sends the caller's roles with each question, and shows an agent only the rules that check it.

**A subagent** an agent starts is a cmod session of its own, so its rules follow the roles of its own agent. A trial session showed this: its role was `tester-role`, and the subagent it started held only `reader-role`. So `sessions.current.roles` is the one place the mod reads. A builder's subagent is therefore not bound by the builder's rules unless its own agent holds the role too. cmod treats a role's `permissions` the same way, and it owns who holds what.

The roles are there before the session's first rule listing. In the trial, `sessions.current.roles` held the role at the session's start and at its first call.

**A check with no session** has no roles, so a rule with `roles` does not run there: a commit, `rulebook check`, and an agent in a harness without cmod. The rule is about who acts, and there nobody is known. A rule's own examples and rule tests still run.

The mod moves from cmod's package 20.21.9 to the current one, because 20.21.9 has no roles. A trial of 33.12.2 in a worktree passed all 243 tests and gave 4 type errors, all in the mod's own test file.

## Verification

- `bun test tests/mod.test.ts -t role` passes: the mod sends a session's roles with each call, reply, and Board post, and an agent reads only the rules that check it.
- `bun test tests/rulebook.test.ts -t role` in `engine/` passes for a pattern, a script, and an agentic rule: a caller with the role is refused, a caller with another role passes, and a rule with no `roles` refuses both.
- Before the release, two real sessions on this checkout, in a scratch project with one rule for `tester-role`. The session that holds the role is refused, and the one that holds another role is not.
- One `@command` check with a role rule takes under 350 ms, timed on the running server.

## Done when

- A rule with `roles: ['engineer']` refuses an engineer session's call and passes an orchestrator session's call.
- A rule with no `roles` runs for both.
- The roles come from cmod's `session.roles`.
- A check finishes in under 350 ms.
- Tests cover all three cases.

## Revisions

1. The first design.
