use super::{git_path, repo_root};
use crate::hook::Harness;
use crate::paths;
use anyhow::{bail, Context, Result};
use clap::ValueEnum;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::io::Write;
use std::process::ExitCode;

const TOOL_TIMEOUT_SECONDS: u64 = 600;
const STOP_TIMEOUT_SECONDS: u64 = 600;
const RECORD_TIMEOUT_SECONDS: u64 = 30;
const GENERATED: &str = "// Written by `rulebook init`. `rulebook uninstall` removes it.";
const BLOCK_START: &str = "# >>> rulebook >>>";
const BLOCK_END: &str = "# <<< rulebook <<<";

const CONFIG: &str = "import { defineConfig, recommended } from '@cmodjs/rulebook'

export default defineConfig({
  extends: [recommended],
  plugins: { project: './rules' },
})
";

const WORKFLOW: &str = "# Written by `rulebook init`. `rulebook uninstall` removes it.
name: rulebook

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  rulebook:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: oven-sh/setup-bun@v2
      - name: Check every rule and linter, and that no rule got weaker
        run: bunx @cmodjs/rulebook@VERSION check --skip=agentic --ci=\"origin/${GITHUB_BASE_REF:-main}\"
";

pub struct Options {
    pub harnesses: Vec<Harness>,
    pub git_hook: bool,
    pub ci: bool,
}

pub struct Change {
    pub path: PathBuf,
    pub what: String,
}

pub fn init(cwd: &Path, options: &Options) -> Result<Vec<Change>> {
    let root = repo_root(cwd)?;
    let binary = std::env::current_exe().context("find the rulebook program")?;
    let binary = binary.canonicalize().unwrap_or(binary);
    let mut changes = Vec::new();
    let config = root.join("rulebook.config.ts");
    if !config.exists() {
        fs::write(&config, CONFIG).with_context(|| format!("write {}", config.display()))?;
        changes.push(Change { path: config, what: "extends recommended, and loads rules from ./rules".into() });
    }
    let harnesses = if options.harnesses.is_empty() { detected(&root) } else { options.harnesses.clone() };
    for harness in harnesses {
        let file = root.join(hooks_file(harness));
        let created = !file.exists();
        if !write_hooks(&file, harness, &binary)? {
            continue;
        }
        if created {
            exclude(&root, hooks_file(harness))?;
        }
        changes.push(Change { path: file, what: format!("runs `rulebook hook` on every {} tool call and reply", name(harness)) });
    }
    if options.git_hook {
        let hook = git_path(&root, "hooks/pre-commit")?;
        if add_block(&hook, &format!("\"{}\" check --staged || exit 1", binary.display()))? {
            changes.push(Change { path: hook, what: "runs `rulebook check --staged` before every commit".into() });
        }
    }
    if options.ci {
        let workflow = root.join(".github/workflows/rulebook.yml");
        if write_changed(&workflow, &WORKFLOW.replace("VERSION", paths::VERSION))? {
            changes.push(Change { path: workflow, what: "runs `rulebook check` on every pull request".into() });
        }
    }
    Ok(changes)
}

pub fn uninstall(cwd: &Path) -> Result<Vec<Change>> {
    let root = repo_root(cwd)?;
    let mut changes = Vec::new();
    for harness in Harness::value_variants() {
        let file = root.join(hooks_file(*harness));
        if remove_hooks(&file, *harness)? {
            unexclude(&root, hooks_file(*harness))?;
            changes.push(Change { path: file, what: format!("no longer runs rulebook for {}", name(*harness)) });
        }
    }
    if let Ok(hook) = git_path(&root, "hooks/pre-commit") {
        if remove_block(&hook)? {
            changes.push(Change { path: hook, what: "no longer runs `rulebook check --staged`".into() });
        }
    }
    let workflow = root.join(".github/workflows/rulebook.yml");
    if fs::read_to_string(&workflow).is_ok_and(|text| text.starts_with("# Written by `rulebook init`")) {
        fs::remove_file(&workflow)?;
        changes.push(Change { path: workflow, what: "deleted".into() });
    }
    Ok(changes)
}

pub fn run(cwd: &Path, options: &Options) -> Result<ExitCode> {
    printed(&init(cwd, options)?, "rulebook is already set up here. `rulebook doctor` checks it.")
}

pub fn run_uninstall(cwd: &Path) -> Result<ExitCode> {
    printed(&uninstall(cwd)?, "rulebook wrote nothing in this project.")
}

fn printed(changes: &[Change], nothing: &str) -> Result<ExitCode> {
    let mut stdout = std::io::stdout();
    if changes.is_empty() {
        writeln!(stdout, "{nothing}")?;
    }
    for change in changes {
        writeln!(stdout, "{}  {}", change.path.display(), change.what)?;
    }
    Ok(ExitCode::SUCCESS)
}

pub fn hooks_file(harness: Harness) -> &'static str {
    match harness {
        Harness::Claude => ".claude/settings.local.json",
        Harness::Codex => ".codex/hooks.json",
        Harness::Cursor => ".cursor/hooks.json",
        Harness::Gemini => ".gemini/settings.json",
        Harness::Copilot => ".github/hooks/rulebook.json",
        Harness::Windsurf => ".windsurf/hooks.json",
        Harness::Amp => ".amp/plugins/rulebook.ts",
        Harness::Opencode => ".opencode/plugins/rulebook.ts",
        Harness::Antigravity => ".agents/hooks.json",
    }
}

pub fn name(harness: Harness) -> &'static str {
    match harness {
        Harness::Claude => "Claude Code",
        Harness::Codex => "Codex",
        Harness::Cursor => "Cursor",
        Harness::Gemini => "Gemini CLI",
        Harness::Copilot => "GitHub Copilot CLI",
        Harness::Windsurf => "Windsurf",
        Harness::Amp => "Amp",
        Harness::Opencode => "OpenCode",
        Harness::Antigravity => "Antigravity",
    }
}

pub fn installed(root: &Path, harness: Harness) -> bool {
    let file = root.join(hooks_file(harness));
    match harness {
        Harness::Amp | Harness::Opencode => fs::read_to_string(&file).is_ok_and(|text| text.starts_with(GENERATED)),
        _ => read_json(&file).is_ok_and(|value| is_ours(&value)),
    }
}

pub fn detected(root: &Path) -> Vec<Harness> {
    let signals: &[(Harness, &[&str])] = &[
        (Harness::Codex, &[".codex", "AGENTS.md"]),
        (Harness::Cursor, &[".cursor", ".cursorrules"]),
        (Harness::Gemini, &[".gemini", "GEMINI.md"]),
        (Harness::Copilot, &[".github/copilot-instructions.md", ".github/instructions", ".github/hooks"]),
        (Harness::Windsurf, &[".windsurf", ".windsurfrules"]),
        (Harness::Amp, &[".amp"]),
        (Harness::Opencode, &[".opencode", "opencode.json"]),
        (Harness::Antigravity, &[".agents"]),
    ];
    signals.iter().filter(|(_, paths)| paths.iter().any(|path| root.join(path).exists())).map(|(harness, _)| *harness).collect()
}

fn write_hooks(file: &Path, harness: Harness, binary: &Path) -> Result<bool> {
    let command = |event: &str| format!("'{}' hook {event} --harness {}", binary.display().to_string().replace('\'', "'\\''"), harness_arg(harness));
    if matches!(harness, Harness::Amp | Harness::Opencode) {
        return write_changed(file, &plugin(harness, binary));
    }
    let mut document = if file.exists() { read_json(file)? } else { json!({}) };
    strip_ours(&mut document);
    if matches!(harness, Harness::Cursor | Harness::Copilot) {
        document.as_object_mut().context("the hooks file holds a JSON object")?.entry("version").or_insert(json!(1));
    }
    let hooks = if harness == Harness::Antigravity {
        document.as_object_mut().context("the hooks file holds a JSON object")?.entry("rulebook").or_insert_with(|| json!({}))
    } else {
        document.as_object_mut().context("the hooks file holds a JSON object")?.entry("hooks").or_insert_with(|| json!({}))
    };
    let hooks = hooks.as_object_mut().context("its hooks hold a JSON object")?;
    for (event, entry) in entries(harness, &command) {
        hooks.entry(event).or_insert_with(|| json!([])).as_array_mut().context("each event holds a list")?.push(entry);
    }
    write_json(file, &document)
}

fn entries(harness: Harness, command: &dyn Fn(&str) -> String) -> Vec<(&'static str, Value)> {
    let tool = TOOL_TIMEOUT_SECONDS;
    let stop = STOP_TIMEOUT_SECONDS;
    match harness {
        Harness::Claude => vec![
            ("PreToolUse", json!({ "hooks": [{ "type": "command", "command": command("PreToolUse"), "timeout": tool }] })),
            ("PostToolUse", json!({ "hooks": [{ "type": "command", "command": command("PostToolUse"), "timeout": RECORD_TIMEOUT_SECONDS }] })),
            ("PostToolUseFailure", json!({ "hooks": [{ "type": "command", "command": command("PostToolUseFailure"), "timeout": RECORD_TIMEOUT_SECONDS }] })),
            ("Stop", json!({ "hooks": [{ "type": "command", "command": command("Stop"), "timeout": stop }] })),
        ],
        Harness::Codex => vec![
            ("PreToolUse", json!({ "hooks": [{ "type": "command", "command": command("PreToolUse"), "timeout": tool }] })),
            ("PostToolUse", json!({ "hooks": [{ "type": "command", "command": command("PostToolUse"), "timeout": RECORD_TIMEOUT_SECONDS }] })),
            ("Stop", json!({ "hooks": [{ "type": "command", "command": command("Stop"), "timeout": stop }] })),
        ],
        Harness::Cursor => vec![
            ("beforeShellExecution", json!({ "command": command("beforeShellExecution"), "timeout": tool, "failClosed": false })),
            ("afterShellExecution", json!({ "command": command("afterShellExecution"), "timeout": RECORD_TIMEOUT_SECONDS, "failClosed": false })),
            ("preToolUse", json!({ "command": command("preToolUse"), "timeout": tool, "failClosed": false })),
            ("postToolUse", json!({ "command": command("postToolUse"), "timeout": RECORD_TIMEOUT_SECONDS, "failClosed": false })),
            ("stop", json!({ "command": command("stop"), "timeout": stop, "failClosed": false })),
        ],
        Harness::Gemini => vec![
            ("BeforeTool", json!({ "matcher": ".*", "hooks": [{ "name": "rulebook-before-tool", "type": "command", "command": command("BeforeTool"), "timeout": tool * 1000 }] })),
            ("AfterTool", json!({ "matcher": ".*", "hooks": [{ "name": "rulebook-after-tool", "type": "command", "command": command("AfterTool"), "timeout": RECORD_TIMEOUT_SECONDS * 1000 }] })),
            ("AfterAgent", json!({ "matcher": "*", "hooks": [{ "name": "rulebook-after-agent", "type": "command", "command": command("AfterAgent"), "timeout": stop * 1000 }] })),
        ],
        Harness::Copilot => vec![
            ("preToolUse", json!({ "type": "command", "bash": command("preToolUse"), "timeoutSec": tool })),
            ("postToolUse", json!({ "type": "command", "bash": command("postToolUse"), "timeoutSec": RECORD_TIMEOUT_SECONDS })),
            ("agentStop", json!({ "type": "command", "bash": command("agentStop"), "timeoutSec": stop })),
        ],
        Harness::Windsurf => vec![
            ("pre_run_command", json!({ "command": command("pre_run_command"), "show_output": true })),
            ("post_run_command", json!({ "command": command("post_run_command"), "show_output": false })),
            ("pre_write_code", json!({ "command": command("pre_write_code"), "show_output": true })),
            ("post_write_code", json!({ "command": command("post_write_code"), "show_output": false })),
        ],
        Harness::Antigravity => vec![
            ("PreToolUse", json!({ "matcher": ".*", "hooks": [{ "type": "command", "command": command("PreToolUse"), "timeout": tool }] })),
            ("Stop", json!({ "command": command("Stop"), "timeout": stop })),
        ],
        Harness::Amp | Harness::Opencode => Vec::new(),
    }
}

fn remove_hooks(file: &Path, harness: Harness) -> Result<bool> {
    if !file.exists() {
        return Ok(false);
    }
    if matches!(harness, Harness::Amp | Harness::Opencode) {
        if !fs::read_to_string(file)?.starts_with(GENERATED) {
            return Ok(false);
        }
        fs::remove_file(file)?;
        remove_empty_parents(file);
        return Ok(true);
    }
    let mut document = read_json(file)?;
    if !is_ours(&document) {
        return Ok(false);
    }
    strip_ours(&mut document);
    let empty = document.as_object().is_some_and(|object| object.iter().all(|(key, value)| key == "version" || value.as_object().is_some_and(Map::is_empty)));
    if empty {
        fs::remove_file(file)?;
        remove_empty_parents(file);
    } else {
        write_json(file, &document)?;
    }
    Ok(true)
}

fn is_ours(value: &Value) -> bool {
    match value {
        Value::String(text) => text.contains("rulebook") && text.contains(" hook ") && text.contains("--harness"),
        Value::Array(items) => items.iter().any(is_ours),
        Value::Object(object) => object.values().any(is_ours),
        _ => false,
    }
}

fn strip_ours(document: &mut Value) {
    let Some(object) = document.as_object_mut() else { return };
    object.remove("rulebook");
    let Some(hooks) = object.get_mut("hooks").and_then(Value::as_object_mut) else { return };
    for entries in hooks.values_mut() {
        if let Some(list) = entries.as_array_mut() {
            list.retain(|entry| !is_ours(entry));
        }
    }
    hooks.retain(|_, entries| entries.as_array().is_none_or(|list| !list.is_empty()));
    if hooks.is_empty() {
        object.remove("hooks");
    }
}

fn plugin(harness: Harness, binary: &Path) -> String {
    let binary = serde_json::to_string(&binary.display().to_string()).unwrap_or_default();
    let run = format!(
        "{GENERATED}
import {{ spawnSync }} from 'node:child_process'

const RULEBOOK = {binary}

function rulebook(event: string, payload: unknown): Record<string, unknown> | null {{
  const run = spawnSync(RULEBOOK, ['hook', event, '--harness', '{}'], {{ input: JSON.stringify(payload), encoding: 'utf8', cwd: process.cwd(), timeout: {} }})
  if (run.error !== undefined) {{
    console.error(`rulebook did not check this: ${{run.error.message}}`)
    return null
  }}
  if (run.stderr.trim() !== '') console.error(run.stderr.trim())
  if (run.stdout.trim() === '') return null
  const answer: unknown = JSON.parse(run.stdout)
  return typeof answer === 'object' && answer !== null ? (answer as Record<string, unknown>) : null
}}
",
        harness_arg(harness),
        TOOL_TIMEOUT_SECONDS * 1000
    );
    match harness {
        Harness::Amp => format!(
            "{run}
export default function (amp: any) {{
  amp.on('tool.call', (event: any) => {{
    const answer = rulebook('tool.call', {{ thread: event?.thread, toolUseID: event?.toolUseID, tool: event?.tool, input: event?.input, cwd: process.cwd() }})
    return answer?.action === 'reject-and-continue' ? answer : {{ action: 'allow' }}
  }})
  amp.on('tool.result', (event: any) => {{
    rulebook('tool.result', {{ thread: event?.thread, toolUseID: event?.toolUseID, tool: event?.tool, input: event?.input, status: event?.status, error: event?.error, output: event?.output, cwd: process.cwd() }})
  }})
  amp.on('agent.end', (event: any) => {{
    if (event?.status && event.status !== 'done') return
    const answer = rulebook('agent.end', {{ thread: event?.thread, status: event?.status, message: event?.message, cwd: process.cwd() }})
    if (answer?.action === 'continue') return answer
  }})
}}
"
        ),
        _ => format!(
            "{run}
export const RulebookPlugin = async () => ({{
  'tool.execute.before': async (input: any, output: any) => {{
    const answer = rulebook('tool.execute.before', {{ sessionID: input?.sessionID ?? '', tool: input?.tool ?? '', args: output?.args ?? input?.args ?? {{}}, cwd: process.cwd() }})
    if (answer?.decision === 'deny' && typeof answer.reason === 'string') throw new Error(answer.reason)
  }},
  'tool.execute.after': async (input: any, output: any) => {{
    rulebook('tool.execute.after', {{ sessionID: input?.sessionID ?? '', tool: input?.tool ?? '', args: input?.args ?? {{}}, output: output?.output ?? '', metadata: output?.metadata ?? {{}}, cwd: process.cwd() }})
  }},
}})

export default RulebookPlugin
"
        ),
    }
}

pub fn harness_arg(harness: Harness) -> String {
    harness.to_possible_value().map(|value| value.get_name().to_string()).unwrap_or_default()
}

fn add_block(file: &Path, body: &str) -> Result<bool> {
    let existing = fs::read_to_string(file).unwrap_or_default();
    let kept = without_block(&existing);
    let start = if kept.trim().is_empty() { "#!/bin/sh\n".to_string() } else { format!("{}\n", kept.trim_end()) };
    if !write_changed(file, &format!("{start}{BLOCK_START}\n{body}\n{BLOCK_END}\n"))? {
        return Ok(false);
    }
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(file, fs::Permissions::from_mode(0o755))?;
    Ok(true)
}

fn remove_block(file: &Path) -> Result<bool> {
    let Ok(existing) = fs::read_to_string(file) else { return Ok(false) };
    if !existing.contains(BLOCK_START) {
        return Ok(false);
    }
    let kept = without_block(&existing);
    if kept.trim().is_empty() || kept.trim() == "#!/bin/sh" {
        fs::remove_file(file)?;
    } else {
        fs::write(file, kept)?;
    }
    Ok(true)
}

fn without_block(text: &str) -> String {
    let mut kept = String::new();
    let mut inside = false;
    for line in text.lines() {
        if line == BLOCK_START {
            inside = true;
        } else if line == BLOCK_END {
            inside = false;
        } else if !inside {
            kept.push_str(line);
            kept.push('\n');
        }
    }
    kept
}

fn exclude(root: &Path, path: &str) -> Result<()> {
    excluded(root, |paths| {
        if !paths.iter().any(|known| known == &format!("/{path}")) {
            paths.push(format!("/{path}"));
        }
    })
}

fn unexclude(root: &Path, path: &str) -> Result<()> {
    excluded(root, |paths| paths.retain(|known| known != &format!("/{path}")))
}

fn excluded(root: &Path, change: impl FnOnce(&mut Vec<String>)) -> Result<()> {
    let Ok(file) = git_path(root, "info/exclude") else { return Ok(()) };
    let existing = fs::read_to_string(&file).unwrap_or_default();
    let mut paths: Vec<String> = block_lines(&existing);
    change(&mut paths);
    let kept = without_block(&existing);
    let text = if paths.is_empty() { kept } else { format!("{}{BLOCK_START}\n{}\n{BLOCK_END}\n", if kept.is_empty() || kept.ends_with('\n') { kept.clone() } else { format!("{kept}\n") }, paths.join("\n")) };
    if text != existing {
        write_changed(&file, &text)?;
    }
    Ok(())
}

fn block_lines(text: &str) -> Vec<String> {
    let mut inside = false;
    let mut lines = Vec::new();
    for line in text.lines() {
        if line == BLOCK_START {
            inside = true;
        } else if line == BLOCK_END {
            inside = false;
        } else if inside {
            lines.push(line.to_string());
        }
    }
    lines
}

fn remove_empty_parents(file: &Path) {
    let mut folder = file.parent();
    while let Some(dir) = folder {
        if fs::remove_dir(dir).is_err() {
            break;
        }
        folder = dir.parent();
    }
}

fn read_json(file: &Path) -> Result<Value> {
    let text = fs::read_to_string(file).with_context(|| format!("read {}", file.display()))?;
    if text.trim().is_empty() {
        return Ok(json!({}));
    }
    let value: Value = serde_json::from_str(&text).with_context(|| format!("{} is not JSON, so rulebook leaves it alone", file.display()))?;
    if !value.is_object() {
        bail!("{} holds no JSON object, so rulebook leaves it alone", file.display());
    }
    Ok(value)
}

fn write_json(file: &Path, value: &Value) -> Result<bool> {
    write_changed(file, &format!("{}\n", serde_json::to_string_pretty(value)?))
}

fn write_changed(file: &Path, text: &str) -> Result<bool> {
    if fs::read_to_string(file).is_ok_and(|existing| existing == text) {
        return Ok(false);
    }
    fs::create_dir_all(file.parent().context("the file has a folder")?)?;
    fs::write(file, text).with_context(|| format!("write {}", file.display()))?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn init_merges_beside_the_entries_a_person_wrote_and_uninstall_leaves_only_theirs() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(".codex/hooks.json");
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        let theirs = json!({ "hooks": { "PreToolUse": [{ "hooks": [{ "type": "command", "command": "echo mine" }] }] } });
        fs::write(&file, theirs.to_string()).unwrap();
        write_hooks(&file, Harness::Codex, Path::new("/bin/rulebook")).unwrap();
        write_hooks(&file, Harness::Codex, Path::new("/bin/rulebook")).unwrap();
        let written = read_json(&file).unwrap();
        assert_eq!(written["hooks"]["PreToolUse"].as_array().unwrap().len(), 2);
        assert_eq!(written["hooks"]["PreToolUse"][1]["hooks"][0]["command"], json!("'/bin/rulebook' hook PreToolUse --harness codex"));
        assert!(remove_hooks(&file, Harness::Codex).unwrap());
        assert_eq!(read_json(&file).unwrap(), theirs);
        assert!(!remove_hooks(&file, Harness::Codex).unwrap());
    }

    #[test]
    fn uninstall_deletes_a_hooks_file_rulebook_created() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(".cursor/hooks.json");
        write_hooks(&file, Harness::Cursor, Path::new("/bin/rulebook")).unwrap();
        assert_eq!(read_json(&file).unwrap()["version"], json!(1));
        assert!(remove_hooks(&file, Harness::Cursor).unwrap());
        assert!(!file.exists() && !dir.path().join(".cursor").exists());
    }

    #[test]
    fn the_pre_commit_block_keeps_the_rest_of_the_hook() {
        let dir = tempfile::tempdir().unwrap();
        let hook = dir.path().join("pre-commit");
        fs::write(&hook, "#!/bin/sh\nnpm test\n").unwrap();
        add_block(&hook, "rulebook check --staged || exit 1").unwrap();
        add_block(&hook, "rulebook check --staged || exit 1").unwrap();
        assert_eq!(fs::read_to_string(&hook).unwrap(), format!("#!/bin/sh\nnpm test\n{BLOCK_START}\nrulebook check --staged || exit 1\n{BLOCK_END}\n"));
        assert!(remove_block(&hook).unwrap());
        assert_eq!(fs::read_to_string(&hook).unwrap(), "#!/bin/sh\nnpm test\n");
    }
}
