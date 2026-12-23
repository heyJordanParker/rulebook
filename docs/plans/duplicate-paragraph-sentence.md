# The duplicate paragraph rule says what it checks

## Problem

Every agent that opens a Prompt in a project with rulebook reads the sentence "Write each instruction in one Prompt." It belongs to the rule `rulebook/duplicate-instructions`. The rule reports only a paragraph that repeats in the same file, or in a CLAUDE.md, AGENTS.md, or GEMINI.md of a folder above it. So an agent learns that a line may never stand in two Skills, while the rule lets it through. Two agents met the sentence on 12-23, and it contradicts what the new /cc teaches. How often it made an agent leave a line out is unknown.

Source: jarvis's review in th_6d2qg3adyoy7-4igtpj.

## rulebook

### Capabilities

none changed. The work repairs this line: "An agent can read every rule that covers a file before it writes that file."

### Precedent

ESLint. A rule's `docs.description` there says what the rule reports, as `no-dupe-keys` says "Disallow duplicate keys in object literals". No new deviation.

### API changes

none. The rule keeps its id, its severity, its messages, and its check.

### Depends on

cmod, unchanged.

## Overlaps

none. How Skills share a line is decided by /cc in dotfiles, and this rule no longer speaks about it.

## UX changes

none

## Architecture

1. One Precedent: ESLint, whose descriptions state what a rule reports.
2. It holds for the whole system after this.
3. The work needs one fact, what the rule reports, and the rule's `description` stores it once.
4. Today's Architecture supports it. Each listing reads that `description`.

```diff
-  description: 'Write each instruction in one Prompt.',
+  description: "Don't repeat a paragraph in a Prompt, or from a CLAUDE.md, AGENTS.md, or GEMINI.md above it.",
```

It adds no work to a check or to the test suite.

## Verification

`bun test engine/tests/rules.test.ts engine/tests/prompts.test.ts` passes. The first test holds the new sentence and fails before the change. The second holds the reports, and stays unedited.

## Done when

- `rulebook inspect rules` prints the new sentence for `rulebook/duplicate-instructions`.
- The rule reports the same repeats as today, shown by the unedited test in `prompts.test.ts`.
- The sentence is in the rulebook version that runs on Jordan's Mac.

## Revisions

1. First version.
