# Rulebook as a 100% Deterministic PHP# Library and Thin CLI

## Request

> We need to rethink rulebook; I don't want it to be a claude code mod anymore. It needs be a php# program. It needs to be absurdly fast. And it needs to be extendible.
>
> Rulebook's goal is to programatically steer agents towards correct behavior by making incorrect behavior impossible.
>
> make sure rulebook will be, fast, reliable, it will be usable everywhere (including having a way to run it for board messages & that kind of thing), and it can run in parallel worktrees many times per minute
>
> Okay, no LLMs

## Problem

Rulebook today is three runtimes stitched together: a Rust CLI shim (`cli/`), an embedded Bun TypeScript engine behind a custom HTTP Unix socket (`engine/`), and a `cmod` Claude Code mod (`src/mod.tsx`).

Verified failures on `0.22.0` (`6057fc4`):
- `cli/src/hook/events.rs` (`caller_of`) strips `roles`, so role-scoped rules are missed by standalone hooks.
- `cli/src/hook/harness.rs` (`unchecked`) fails open on hook/engine errors instead of distinguishing an unavailable check from a pass.
- `engine/src/state.ts` (`takeApproval`) matches one-time approvals globally by subject and expiry, allowing one session to consume another session's approval.
- `engine/src/edit.ts` (`editedPath` / `editedText`) reads only the first target of `apply_patch` and returns empty text, missing forbidden edits in multi-file patches.
- `cli/src/commands/init.rs` and `cli/src/hook/events.rs` hardcode harness-specific quirks and skip post-tool recording on some harnesses, breaking `@finish` reliability.
- `engine/src/agent.ts` (`claude -p`) and `engine/src/jev.ts` (`cmod secret get`) introduce slow, non-deterministic LLM calls, 2.4 GB RAM spikes, and `cmod` lock-in.
- `engine/src/profile.ts` uses a 260-line Bun `AsyncLocalStorage` + 100 ms `ps` polling hack and clock-based `timeout`s.
- A shared resident socket server contends across parallel worktrees and carries mutable cross-session state.

## Solution

Replace the Rust CLI, Bun server, hand-rolled profiler, LLM runners, harness-specific hook logic, and `cmod` mod with one **100% deterministic, offline, harness-agnostic, zero-credential PHP# package** (`rulebook/`):
- **In-process PHP# library (`app/`):** imported directly by Infinity (also a PHP# app) inside each worktree's sandboxed worker — zero subprocess spawn, zero IPC, zero shared daemon.
- **Thin native PHP# CLI (`app/Commands.sharp`):** compiles a checkout's config and `.sharp` rules once into PHP#'s cache keyed by hash (like `sharp run`) for standalone adapters, Board post checks (`@board/...`), git pre-commit, pre-release gates, and CI.
- **Check composition (`Check`):** compiled check mechanisms (`PatternCheck`, `SharpRuleCheck`, `LinterCheck`) composed via PHP# DI (`module { singleton List<Check> }`), separated from folder-discovered policy rules.
- **Linters as rules:** external project linters (`sharp`, `bun`, `mago`, `ruff`, `stylelint`, `selene`, `shellcheck`, `pint`) live as rules inside `BuiltinPlugin` (like ESLint + Prettier).
- **Idle-computer timing & strict limits:** first-party PHP# `Sharp.Diagnostics` (`Activity`, `#th_lcg5wjx3idae`) measures `all cores`, `slowest core`, `waits`, and `time` (`slowest core + waits`) with optional strictly enforced `limit`s.
- **Two first-class scopes:** `scope: edit` (fast automated checks on every file write, read, command, reply, or Board post) and `scope: all` (manual, pre-release, `--staged`, and `--ci` checks).
- **Harness-agnostic prompts:** built-in prompt checks operate on the files declared by `files` (defaulting in `recommended` to the generic `AGENTS.md` / `SKILL.md` standard) and follow `@file` imports inside Markdown files. No hardcoded Claude or Antigravity logic.
- **Deleted:** `ask` severity, `rulebook approve` (and `rulebook/no-self-approval`), LLM-based rules (`claude -p` and Jev in core), `rulebook/Rules`, `rulebook/Results`, `/rulebook` sidebar UI, and all `cmod` coupling.

## Precedents

- **Rule evaluation, config cascade, plugins, baselines, and linters-as-rules:** **ESLint** (https://eslint.org/docs/latest/) and **PHPStan / Mago** (line-number-free baselines).
  - Deviation: evaluates virtual `@`-named inputs (`@command`, `@reply`, `@finish`, `@board/...`, custom `@<name>`) alongside files.
  - Deviation: evaluates a normalized batch of `add`, `edit`, `move`, `delete`, and `read` targets with full `before` and `after` text.
  - Deviation: rules declare `roles` and a one-line `description` callers can show agents before they write.
  - Deviation: rules can be declarative patterns (`.yml`) alongside PHP# rule classes (`.sharp`), plus external project linters as rules.
- **Check composition:** **Go `analysis`** (https://pkg.go.dev/golang.org/x/tools/go/analysis) via PHP# DI (`module { singleton List<Check> }`).
- **Timing and limits:** **PHP# `Sharp.Diagnostics` (`Activity`)** (precedent: .NET `System.Diagnostics.Activity`, `#th_lcg5wjx3idae`).
- **Subprocess file-access security:** **OS Sandbox** (Linux Landlock / macOS Seatbelt — owned by the execution layer, not Rulebook).

## Config Cascade & Opt-In

Rulebook turns on **no rule by itself**. `BuiltinPlugin` exports built-in rules off by default; configs opt in via `extends: [recommended]` or explicit entries in `rules`.

Configs merge in three layers (later layers override earlier ones per rule ID):
1. **Global config** (`~/.config/rulebook/rulebook.config.sharp`) — personal rules applied in every project.
2. **Project root config** (`<repo>/rulebook.config.sharp`) — project plugins, prompt globs, linter rules, and overrides.
3. **Nested folder config** (`<repo>/<subdir>/rulebook.config.sharp`) — optional subfolder overrides (nearest config above the target file wins).

`rulebook check --ci <base>` fails if any committed config weakens a rule without a `reason`.

## Architecture

### Runtime

```text
rulebook/
├── app/                             # PHP# library + CLI (PHP# compiles app/ and tests/)
│   ├── Rulebook.sharp               # Rulebook(List<Check>) evaluator
│   ├── Commands.sharp               # thin native PHP# CLI entry points
│   ├── Checks/                      # Go analysis mechanisms composed via PHP# DI
│   │   ├── PatternCheck.sharp       # .yml AST (via ast-grep when covered), Shell AST, regex & finish
│   │   ├── SharpRuleCheck.sharp     # .sharp rule classes (compiled once per hash into PHP# cache)
│   │   └── LinterCheck.sharp        # external linters registered as rules in BuiltinPlugin
│   └── BuiltinPlugin/               # prompt rules, self-audit rules & built-in linter rules
└── tests/                           # PHP# test suite (`sharp test`)
```

### In-Process Library API

```text
Rulebook(List<Check>)
├── evaluate(request)                # pure, offline, stateless across parallel worktrees
│   ├── root                         # checkout / worktree root
│   ├── scope                        # edit (automated per-edit) or all (manual, pre-release, CI)
│   ├── roles                        # caller-verified roles (required, may be empty)
│   ├── overrides                    # per-session severity overrides
│   ├── trace                        # caller-owned deduplicated @finish tool history
│   ├── targets[]                    # every touched file or @-message in one batch
│   │   ├── kind                     # add, edit, move, delete, read, or message
│   │   ├── path                     # file path or @command, @reply, @finish, @board/...
│   │   ├── before                   # previous full text
│   │   └── after                    # proposed full text
│   └── returns
│       ├── status                   # ok or unavailable (never fails open)
│       ├── findings[]               # path, line, rule, severity, message, fix (bounded payloads)
│       ├── failures[]               # broken check, linter, or limit diagnostics
│       └── timings                  # Sharp.Diagnostics Activity tree (work, waits, idle time)
└── inspectRules(root, path, roles)  # active rule IDs, descriptions & severities
```

### Authoring & Plugin API

```text
~/.config/rulebook/
└── rulebook.config.sharp            # global config (layer 1, applied in every project)
project/
├── rulebook.config.sharp            # project config (layer 2, compiled per Decision 109)
│   ├── extends                      # base configs & Composer plugin presets
│   ├── plugins                      # local rule folders & Composer packages
│   ├── files                        # prompt globs (default in recommended: AGENTS.md, SKILL.md + @file imports)
│   ├── tests                        # rule test globs
│   ├── rules                        # severity, runs, roles, limit & option overrides (incl. linters)
│   ├── messages                     # custom @-message sources
│   ├── limit                        # optional strict idle-computer time limit
│   └── existingErrors               # untouched-line severity
├── .rulebook/
│   └── baseline.json                # committed line-number-free warning baseline (file, rule, message, count)
└── rules/
    ├── *.sharp                      # native PHP# rule classes
    └── *.yml                        # AST, command, regex & finish patterns
```

### Engine Details

- **Shell AST (`@command`) & Cross-OS `CommandWrapper`:** `ShellParser` is 100% OS-agnostic POSIX shell parsing (pipelines, redirects, heredocs, quoting, variable assignments) and exposes `Shell { commands, reads, writes, isFullyParsed }` (`isFullyParsed` is informational only — never refuses on its own). Each `ShellCommand` exposes `{ argv, target, line, input, env }` where `input` carries heredoc bodies, `-c` script bodies, and piped stdin, `env` carries statically known variable assignments in scope, and `target` is resolved by an encapsulated cross-OS `CommandWrapper` module (declarative `(program, valueFlags, positionalArgs)` specs covering POSIX, Linux, and macOS wrappers like `sudo`, `env`, `nice`, `nohup`, `timeout`, `ionice`, `taskset`, `chrt`, `setsid`, `taskpolicy`, `caffeinate`, `arch`). Hard subprocess OS/display restrictions stay outside Rulebook.
- **Freshness (`@finish`):** Gates any configured command pattern (`before`) or turn end (`Stop`). When a test command's exit status is masked by a pipe or operator (`|`, `||`, `;`), strips ANSI from captured output and requires an explicit passing test summary (`>= 1` passed, `0` failed) to count as passing.
- **Built-in self-audit & guard rules (in `BuiltinPlugin`, off by default):**
  - `rulebook/dead-globs`: in `scope: all`, warns when an active rule's `files:` glob matches 0 repo files.
  - `rulebook/contradictions`: extracts commands from shell code fences in configured prompt files (following `@file` imports) and warns if an active `@command` rule denies them.
  - `rulebook/guard`: blocks edits to active `rulebook.config.sharp` and plugin rule folders for the `roles` configured on the rule (e.g. `roles: ['builder']`), so designated maintainer roles and humans can still fix broken rules.
- **Bounded refusal payloads:** Keeps denials crisp (`<= 600B` per tool denial, `<= 1500B` per stop block) to protect agent context windows.

### CLI (`app/Commands.sharp`)

```text
rulebook
├── check                            # scope: all (files, --staged, --ci, --stdin-file-path, --command, --skip, --strict, --format text|json|github|sarif)
├── hook <event> --harness <name>    # thin standalone translation layer (stdin JSON -> canonical Request -> stdout JSON; zero rule logic)
├── sync [--shared]                  # write/refresh standalone harness hooks (--shared degrades cleanly if binary is absent)
├── try                              # dry-run a command, write, read, or message without executing
├── inspect [id]                     # list active rules, or print one rule whole (source, matcher, fix, examples, recent hits)
├── baseline [--prune]               # record existing warnings in .rulebook/baseline.json without line numbers; --prune drops fixed ones
├── status                           # rule fire counts
├── log                              # refusal, warn & shadow history
├── init                             # project config, git hook & CI workflow
├── uninstall                        # remove rulebook-written hooks & workflow
├── doctor                           # verify setup
└── completions                      # shell completions
```

- **Thin standalone `hook` translation layer (isolated from `Rulebook::evaluate()`):**
  - Core `Rulebook::evaluate()` stays 100% harness-agnostic; Infinity calls it directly in-process and never calls `rulebook hook`.
  - `rulebook hook` translates standalone harness payloads into canonical `Request` (`Scope.Edit`), preserving `roles` and failing closed on `Unavailable`:
    - **Codex:** expands multi-file `apply_patch` into `targets[]` with full `before` and `after` text for every added, updated, moved, or deleted file.
    - **Antigravity:** reads `write_file(Path, Content)` and `edit_file(Path, Target, Replacement)` alongside standard field names.
    - **Other harnesses:** Claude Code, Cursor, Gemini, Copilot, Windsurf, Amp, OpenCode.
- **TypeScript `bun check` threads:** `bun lint` and `bun check` run on two threads, and `bun check` takes `--no-follow-imports`, because four threads cost Dent's `App.tsx` a third more processor time than two (`#th_622gsgur5j22-ak2spj`, built in 05df483).

## Caller & Harness Boundary

- **Rulebook owns:** config resolution, Composer plugin and rule loading, AST (including PHP#), shell AST, regex, and finish evaluation, external linter execution inside `root`, structured diagnostics, `Sharp.Diagnostics` timings and strict idle-time limits, baseline management, and standalone CLI commands.
- **Infinity & harness adapters own:** harness-specific payloads (Claude Code, Codex, Antigravity, Cursor, etc.), expanding multi-file patches into complete `targets[]` with `before` and `after` text, verified `roles` and `sessionId`, recording each real tool outcome once for `trace`, OS-level checkout sandboxing (file, process, network), enforcing decisions (`error` refused, `unavailable` held), and semantic judgment via Reviewer agents.
- **Board / `cmod` owns:** rendering Board posts and passing them as `@board/<channel>/<thread>.md` (in-process or via `rulebook check --stdin-file-path`).

## Timing Output (`Sharp.Diagnostics`)

`rulebook check` prints PHP#'s four-column table (under 1s in `ms`, zero lines omitted); `Rulebook::evaluate()` returns the same structured `Activity` tree on `Result.timings`.

```text
3 errors, 0 warnings in 42 files
                                  all cores   slowest core   waits    time
rulebook check, on 8 cores            4.1s           0.8s    0.0s    0.8s
  sharp/require-rustfmt, 42 times     3.4s           0.6s    0.0s    0.6s   of 1.0s
  parsing, 42 times                   0.5s           0.1s    0.0s    0.1s
  loading configs                     0.1s           0.1s    0.0s    0.1s
  other                               0.1s           0.0s    0.0s    0.0s
```

Hitting a rule's `limit` ends the rule and its child processes:

```text
error: sharp/require-rustfmt was ended at its limit of 1.0s (1.0s of work, 0.0s waiting).
```

## Capabilities

51 of the 56 Capabilities in `rulebook/Capabilities.md` have a place in Rulebook (with rule authoring narrowed to `.yml` patterns and `.sharp` scripts).

5 are removed or moved out:
- Interactive `ask` prompts on a call — deleted (`error` refuses).
- One-time `rulebook approve` overrides — deleted (fix or narrow the rule; `--skip` / `RULEBOOK=0` for manual local runs).
- Jev / Claude LLM-based rules — removed from core (semantic judgment belongs to Infinity Reviewers; external plugins remain possible via `Check` DI).
- Seeing `/rulebook` results beside a session — moves to Infinity or host UI (`cmod` sidebar deleted).
- Hearing when a `/rulebook` run changes — moves to Infinity or host UI (`rulebook/Results` deleted).

## Plan

### Stage 1 — Rewrite & validate (zero changes to installed `0.22.0` anywhere)
1. **Core PHP# library & DI `Checks` (`lib/`):**
   - Implement `Rulebook(List<Check>)`, `evaluate(request)`, and `inspectRules(root, path, roles)` with 3-layer config cascade (`~/.config/rulebook/` -> project root -> nested folder) and pre-compiled rule library loading (PHP# Decision 109).
   - Implement `PatternCheck` (`.yml` AST via tree-sitter incl. PHP#, shell AST `{ commands, reads, writes, isFullyParsed }`, regex, `@finish` with `before` and conservative piped/masked test-output verification), `SharpRuleCheck` (`.sharp` rule classes), and `LinterCheck` (external linters as rules in `BuiltinPlugin`).
   - Wire `Sharp.Diagnostics` `Activity` timings and strict idle-computer `limit`s across config load, parsing, rules, and linters.
   - Implement `BuiltinPlugin` (`recommended` generic `AGENTS.md`/`SKILL.md` + `@file` import rules, `dead-globs`, `contradictions`, `guard`, `no-suppressions`, and built-in linter rules).
2. **Thin native CLI (`bin/rulebook`):**
   - Implement `check` (`scope: all`, `--staged`, `--ci`, `--stdin-file-path`, `--command`, `--skip`, `--strict`, `--format text|json|github|sarif`), `try`, `inspect [id]`, `baseline [--prune]`, `status`, `log`, `init`, `uninstall`, `doctor`, and `completions`.
   - Keep core 100% harness-agnostic (no Antigravity/Claude-specific code).
3. **Validate in isolation:**
   - Full `sharp test` suite covering all verified incidents, parallel worktrees, `Sharp.Diagnostics` idle-computer limits under CPU load, and side-by-side parity tests against `0.22.0` without replacing the installed binary or touching any other repo.

### Stage 2 — Wait for Infinity to be ready & reliable
- Hold global cutover while Infinity stabilizes its per-worktree sandboxed workers, harness adapters, and in-process `Rulebook` integration.

### Stage 3 — Migrate everything & cut over
- Wire Board / `cmod` to pass rendered `@board/...` text into Rulebook.
- Migrate the 7 configs (`rulebook.config.ts` -> `rulebook.config.sharp`) and 189 `.ts` rules to `.sharp` (21 `.yml` rules stay as-is; 1 `.yml` drops `severity: ask`; 1 `.md` LLM rule moves out to a Reviewer / audit skill).
- Swap the installed `rulebook` binary and delete `cli/`, `engine/`, and `src/mod.tsx`.

## Verification

- **Correctness:** Reproduce all original verified incidents against `Rulebook::evaluate()`: role-scoped rules (builder refused, reviewer allowed, empty roles respected), multi-file `add`/`edit`/`move`/`delete`/`read` batches, fail-closed `status: unavailable` on broken mandatory check/config, piped/masked test runs (`test | tail -15`, `test || true`) rejected unless a real pass summary appears, and `@finish` gating both `before` commands and `Stop`.
- **Concurrency & speed:** Run parallel evaluations across concurrent worktrees without lock contention; verify `Sharp.Diagnostics` idle-computer `time` and strict `limit` enforcement under heavy CPU load.
- **Migration parity:** Run `rulebook check` across migrated repos and confirm findings match before/after cutover.

## Done when

- `rulebook` ships as one native PHP# package (`lib/` + `bin/rulebook`) with zero Rust, Bun, LLM, or `cmod` dependencies.
- Infinity calls `Rulebook::evaluate()` in-process across parallel worktrees with zero prompts, zero approval leaks, and fail-closed `unavailable` reporting.
- All 7 local configs and 189 `.ts` rules are migrated to `.sharp`, and `cli/`, `engine/`, and `src/mod.tsx` are removed.

## Revisions

6. Folded in approved `#th_3priydalyhuy-av5dpj` (`#th_3priydalyhuy-av62pj`): OS-agnostic POSIX `ShellParser.sharp`, encapsulated cross-OS `CommandWrapper.sharp` (flag-with-argument aware), and structured `ShellCommand(argv, target, line, input, env)` so `@command` rules never regex raw command strings.
5. Added thin, isolated standalone `rulebook hook` translation layer (Codex multi-file `apply_patch`, Antigravity `write_file(Path, Content)` / `edit_file(Path, Target, Replacement)`, plus Claude Code, Cursor, Gemini, Copilot, Windsurf, Amp, OpenCode) and `rulebook sync --shared` (approved on `#th_knmgncrj2qt3-aqxkpj`), while keeping `Rulebook::evaluate()` 100% harness-agnostic for Infinity in-process calls; recorded `bun check` on two threads with `--no-follow-imports` (`#th_622gsgur5j22-ak3npj`).
4. Aligned paths and mechanisms with PHP# 0.24.255 (`app/` + `app/Commands.sharp`, hash-keyed compilation of checkout `.sharp` rules into PHP# cache, `ast-grep` invoked only when a `.yml` AST rule covers the target file, and `Sharp.Diagnostics` wired once `#th_lcg5wjx3idae` lands).
3. Added sliced Plan, Verification, and Done when backed by local machine audit (7 configs, 189 `.ts` rules, 22 `.yml` rules).
2. Folded in approved additions (`kind: read`, `rulebook try`, `rulebook inspect [id]`, `--format github|sarif`, `.rulebook/baseline.json` with `--prune`, `Shell` AST on `@command` with OS sandbox for subprocess security, `finish.before` + conservative piped/masked test output verification, bounded refusal payloads). Made core harness-agnostic (`AGENTS.md` / `SKILL.md` + `@file` imports, zero Antigravity/Claude hardcoding), specified the 3-layer config cascade and opt-in model, and scoped `rulebook/guard` by `roles`.
1. Initial unified design: native PHP# library + thin CLI, Go `analysis` + PHP# DI `Check` composition, ESLint config/plugins with linters-as-rules, pre-compiled rule library (Decision 109), `Sharp.Diagnostics` idle-computer timing & strict limits, `scope: edit | all`, zero daemon, zero `ask`/`approve`, zero LLMs.
