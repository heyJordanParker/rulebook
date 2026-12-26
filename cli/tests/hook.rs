use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

struct Home {
    dir: tempfile::TempDir,
}

impl Home {
    fn new() -> Home {
        let dir = tempfile::Builder::new().prefix("rbh").tempdir_in("/tmp").unwrap();
        let home = Home { dir };
        fs::create_dir_all(home.project()).unwrap();
        Command::new("git").args(["init", "-q"]).current_dir(home.project()).status().unwrap();
        home.write("config/rulebook/rulebook.config.ts", "export default { plugins: { global: './rules' }, files: ['**/CLAUDE.md'] }\n");
        home.write("config/rulebook/rules/block-npx.ts", "export default { description: 'Run the project scripts, never npx.', files: ['@command'], create: (context) => ({ Command: (command) => { if (command.program === 'npx') context.report({ node: command }) } }) }\n");
        home.write("config/rulebook/rules/ask-before-pushing.ts", "export default { description: 'Ask before pushing.', files: ['@command'], severity: 'ask', create: (context) => ({ Command: (command) => { if (command.program === 'git' && command.args[0] === 'push') context.report({ node: command }) } }) }\n");
        home.write("config/rulebook/rules/block-maybe.ts", "export default { description: 'State what you checked.', files: ['@reply'], create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes('maybe')) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n");
        home
    }

    fn path(&self) -> &Path {
        self.dir.path()
    }

    fn project(&self) -> PathBuf {
        self.path().join("project")
    }

    fn write(&self, relative: &str, text: &str) {
        let file = self.path().join(relative);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn rulebook(&self, args: &[&str], stdin: &str) -> Output {
        self.rulebook_in(args, stdin, &[])
    }

    fn rulebook_in(&self, args: &[&str], stdin: &str, environment: &[(&str, &str)]) -> Output {
        self.rulebook_from(&self.project(), args, stdin, environment)
    }

    fn rulebook_from(&self, folder: &Path, args: &[&str], stdin: &str, environment: &[(&str, &str)]) -> Output {
        let engine = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/src/main.ts");
        let mut child = Command::new(env!("CARGO_BIN_EXE_rulebook"))
            .args(args)
            .current_dir(folder)
            .env("HOME", self.path())
            .env("XDG_CONFIG_HOME", self.path().join("config"))
            .env("TMPDIR", self.path())
            .env("RULEBOOK_ENGINE", engine)
            .env("RULEBOOK_IDLE_EXIT_MS", "4000")
            .env_remove("CLAUDE_CONFIG_DIR")
            .env_remove("CLAUDE_CODE_SESSION_ID")
            .env_remove("RULEBOOK")
            .envs(environment.iter().copied())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        child.stdin.take().unwrap().write_all(stdin.as_bytes()).unwrap();
        child.wait_with_output().unwrap()
    }

    fn hook(&self, harness: &str, event: &str, payload: Value) -> (i32, String, String) {
        let output = self.rulebook(&["hook", event, "--harness", harness], &payload.to_string());
        (output.status.code().unwrap(), String::from_utf8(output.stdout).unwrap(), String::from_utf8(output.stderr).unwrap())
    }

    fn bash(&self, command: &str) -> Value {
        json!({ "hook_event_name": "PreToolUse", "tool_name": "Bash", "tool_input": { "command": command }, "cwd": self.project(), "session_id": "session" })
    }
}

const REFUSED: &str = "Command refused. Fix every error, then send it again.\n\n  1  error  global/block-npx  Run the project scripts, never npx.\n     > npx tsc";

fn printed(stdout: &str) -> Value {
    serde_json::from_str(stdout).unwrap_or_else(|_| panic!("not JSON: {stdout}"))
}

#[test]
fn a_claude_code_hook_refuses_a_command_a_rule_flags_and_asks_for_an_ask_rule() {
    let home = Home::new();
    let (code, stdout, _) = home.hook("claude", "PreToolUse", home.bash("npx tsc"));
    assert_eq!(printed(&stdout), json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": REFUSED } }));
    assert_eq!(code, 0);
    assert_eq!(home.hook("claude", "PreToolUse", home.bash("bun run check")), (0, String::new(), String::new()));
    let (code, stdout, _) = home.hook("claude", "PreToolUse", home.bash("git push"));
    let asked: Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!((code, asked["hookSpecificOutput"]["permissionDecision"].as_str()), (0, Some("ask")));
}

#[test]
fn a_check_never_sees_the_session_that_started_the_server() {
    let home = Home::new();
    home.write("config/rulebook/rules/block-inherited-sessions.ts", "export default { description: 'Read the session from the call.', files: ['@command'], create: (context) => { if (process.env.CLAUDE_CODE_SESSION_ID !== undefined) context.report({ node: context.sourceCode.ast }); return {} } }\n");
    let first = home.rulebook_in(&["hook", "PreToolUse", "--harness", "claude"], &home.bash("ls").to_string(), &[("CLAUDE_CODE_SESSION_ID", "first")]);
    assert_eq!((first.status.code(), String::from_utf8(first.stdout).unwrap()), (Some(0), String::new()));
}

#[test]
fn a_program_a_rule_runs_still_starts_after_the_folder_the_server_started_in_is_deleted() {
    let home = Home::new();
    home.write("config/rulebook/rules/require-a-folder.ts", "export default { description: 'Run programs in a folder that exists.', files: ['@command'], create: (context) => { if (Bun.spawnSync(['/bin/pwd', '-P']).exitCode !== 0) context.report({ node: context.sourceCode.ast }); return {} } }\n");
    let started = home.path().join("started");
    fs::create_dir(&started).unwrap();
    assert_eq!(home.rulebook_from(&started, &["check", "--command", "ls"], "", &[]).status.code(), Some(0));
    fs::remove_dir(&started).unwrap();
    let checked = home.rulebook(&["check", "--command", "ls"], "");
    assert_eq!((checked.status.code(), String::from_utf8(checked.stdout).unwrap()), (Some(0), String::new()));
}

#[test]
fn a_rule_reads_the_home_folder_of_the_session_that_asks_whichever_home_started_the_server() {
    let home = Home::new();
    home.write("config/rulebook/rules/require-own-home.ts", "import { homedir } from 'node:os'\nconst HOME = homedir()\nexport default { description: 'Read the home folder of the session that asks.', files: ['@command'], create: (context) => { const read = [HOME, Bun.spawnSync(['/usr/bin/printenv', 'HOME']).stdout.toString().trim(), Bun.spawnSync({ cmd: ['/usr/bin/printenv', 'HOME'] }).stdout.toString().trim()]; if (read.some((folder) => folder !== process.env.HOME)) context.report({ node: context.sourceCode.ast }); return {} } }\n");
    let other = home.path().join("other");
    fs::create_dir(&other).unwrap();
    for asking in [other.as_path(), home.path()] {
        let checked = home.rulebook_in(&["check", "--command", "ls"], "", &[("HOME", asking.to_str().unwrap())]);
        assert_eq!((checked.status.code(), String::from_utf8(checked.stdout).unwrap()), (Some(0), String::new()), "{}", asking.display());
    }
}

#[test]
fn a_newer_build_ends_the_running_server_and_an_older_one_asks_the_newer() {
    let home = Home::new();
    let engine = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine");
    let build = |name: &str, seconds: u64| {
        let copy = home.path().join(name);
        fs::create_dir_all(copy.join("src")).unwrap();
        for linked in ["node_modules", "package.json", "tsconfig.json"] {
            std::os::unix::fs::symlink(engine.join(linked), copy.join(linked)).unwrap();
        }
        for source in fs::read_dir(engine.join("src")).unwrap().map(|entry| entry.unwrap().path()) {
            let file = copy.join("src").join(source.file_name().unwrap());
            fs::copy(&source, &file).unwrap();
            fs::File::options().write(true).open(&file).unwrap().set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(seconds)).unwrap();
        }
        copy.join("src/main.ts").into_os_string().into_string().unwrap()
    };
    let (older, newer) = (build("older", 1_000), build("newer", 2_000));
    let servers = |engine: &str| {
        let refused = home.rulebook_in(&["check", "--command", "npx tsc"], "", &[("RULEBOOK_ENGINE", engine)]);
        assert_eq!(refused.status.code(), Some(1), "{}", String::from_utf8_lossy(&refused.stderr));
        let listed = Command::new("ps").args(["-axww", "-o", "command="]).output().unwrap();
        let started = format!("__run_server --socket {}", home.path().display());
        String::from_utf8_lossy(&listed.stdout).lines().filter(|line| line.contains(&started)).map(|line| line.contains(&newer)).collect::<Vec<bool>>()
    };
    assert_eq!(servers(&older), [false]);
    assert_eq!(servers(&newer), [true]);
    assert_eq!(servers(&older), [true]);
}

#[test]
fn every_harness_gets_the_refusal_in_its_own_form() {
    let home = Home::new();
    let (code, stdout, _) = home.hook("cursor", "beforeShellExecution", json!({ "command": "npx tsc", "cwd": home.project(), "conversation_id": "c" }));
    assert_eq!((code, serde_json::from_str::<Value>(&stdout).unwrap()["permission"].as_str()), (0, Some("deny")));
    let (code, stdout, _) = home.hook("gemini", "BeforeTool", json!({ "tool_name": "run_shell_command", "tool_input": { "command": "npx tsc" }, "cwd": home.project(), "session_id": "g" }));
    assert_eq!((code, serde_json::from_str::<Value>(&stdout).unwrap()["decision"].as_str()), (0, Some("deny")));
    let (code, _, stderr) = home.hook("codex", "PreToolUse", json!({ "tool_name": "shell", "tool_input": { "command": ["bash", "-lc", "npx tsc"] }, "cwd": home.project(), "session_id": "x" }));
    assert_eq!((code, stderr), (2, format!("{REFUSED}\n")));
}

#[test]
fn a_stop_hook_refuses_a_reply_a_rule_flags_once_per_turn() {
    let home = Home::new();
    let stop = |again: bool| json!({ "hook_event_name": "Stop", "last_assistant_message": "It maybe works.", "cwd": home.project(), "stop_hook_active": again });
    let (code, stdout, _) = home.hook("claude", "Stop", stop(false));
    let blocked = printed(&stdout);
    assert_eq!((code, blocked["decision"].as_str()), (0, Some("block")));
    assert!(blocked["reason"].as_str().unwrap().contains("global/block-maybe"), "{stdout}");
    let (code, stdout, _) = home.hook("claude", "Stop", stop(true));
    let warned = printed(&stdout);
    assert_eq!((code, warned.get("decision")), (0, None));
    assert!(warned["systemMessage"].as_str().unwrap().contains("global/block-maybe"), "{stdout}");
}

#[test]
fn a_hook_lets_the_call_through_and_says_why_when_rulebook_cannot_check_it() {
    let home = Home::new();
    home.write("config/rulebook/rulebook.config.ts", "export default { probes: [] }\n");
    let (code, stdout, stderr) = home.hook("claude", "PreToolUse", home.bash("npx tsc"));
    assert_eq!((code, stdout.as_str()), (1, ""));
    assert!(stderr.contains("\"probes\" is not a rulebook config key"), "{stderr}");
    let (code, stdout, _) = home.hook("codex", "PreToolUse", home.bash("npx tsc"));
    assert_eq!(code, 0);
    assert!(printed(&stdout)["systemMessage"].as_str().unwrap().contains("\"probes\" is not a rulebook config key"), "{stdout}");
}

#[test]
fn check_command_checks_one_command_line_without_running_it() {
    let home = Home::new();
    let refused = home.rulebook(&["check", "--command", "npx tsc"], "");
    assert_eq!(refused.status.code(), Some(1));
    assert!(String::from_utf8_lossy(&refused.stdout).contains("global/block-npx"));
    assert_eq!(home.rulebook(&["check", "--command", "bun test"], "").status.code(), Some(0));
}

#[test]
fn a_person_approves_one_refused_command_once_and_the_log_names_both() {
    let home = Home::new();
    assert_eq!(home.rulebook(&["approve", "npx tsc"], "").status.code(), Some(0));
    let (code, stdout, _) = home.hook("claude", "PreToolUse", home.bash("npx tsc"));
    let allowed: Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!((code, allowed["hookSpecificOutput"]["additionalContext"].as_str()), (0, Some("npx tsc was allowed once, because a person ran `rulebook approve` for it.")));
    let (_, stdout, _) = home.hook("claude", "PreToolUse", home.bash("npx tsc"));
    assert_eq!(printed(&stdout)["hookSpecificOutput"]["permissionDecision"].as_str(), Some("deny"));
    let log: Vec<Value> = serde_json::from_slice(&home.rulebook(&["log", "--json"], "").stdout).unwrap();
    let kinds: Vec<&str> = log.iter().map(|event| event["kind"].as_str().unwrap()).collect();
    assert_eq!(kinds, ["approved", "refused"]);
    let status: Value = serde_json::from_slice(&home.rulebook(&["status", "--json"], "").stdout).unwrap();
    assert_eq!((status["events"]["refused"].as_u64(), status["events"]["approved"].as_u64()), (Some(1), Some(1)));
}

#[test]
fn a_stop_hook_refuses_until_the_tests_pass_after_the_last_edit() {
    let home = Home::new();
    home.write("config/rulebook/rules/require-tests.yml", "description: Run the tests after the last edit.\nfinish: { run: 'bun test', after: ['src/**'] }\n");
    let file = home.project().join("src/a.ts");
    home.write("project/src/a.ts", "export const a = 1\n");
    let stop = json!({ "hook_event_name": "Stop", "last_assistant_message": "Done.", "cwd": home.project(), "session_id": "session", "stop_hook_active": false });
    let after = |tool: &str, input: Value, response: Value| json!({ "hook_event_name": "PostToolUse", "tool_name": tool, "tool_input": input, "tool_response": response, "cwd": home.project(), "session_id": "session" });
    assert_eq!(home.hook("claude", "PostToolUse", after("Write", json!({ "file_path": file, "content": "export const a = 1\n" }), json!({}))), (0, String::new(), String::new()));
    let (_, stdout, _) = home.hook("claude", "Stop", stop.clone());
    assert!(printed(&stdout)["reason"].as_str().unwrap().contains("global/require-tests"), "{stdout}");
    let failed = json!({ "hook_event_name": "PostToolUseFailure", "tool_name": "Bash", "tool_input": { "command": "bun test" }, "error": "Exit code 1", "cwd": home.project(), "session_id": "session" });
    home.hook("claude", "PostToolUseFailure", failed);
    assert_eq!(printed(&home.hook("claude", "Stop", stop.clone()).1)["decision"].as_str(), Some("block"));
    home.hook("claude", "PostToolUse", after("Bash", json!({ "command": "bun test" }), json!({ "stdout": "3 pass\n0 fail\n", "stderr": "" })));
    assert_eq!(home.hook("claude", "Stop", stop), (0, String::new(), String::new()));
}

#[test]
fn init_hooks_a_harness_and_the_git_commit_and_uninstall_removes_only_what_init_wrote() {
    let home = Home::new();
    home.write("project/.codex/hooks.json", "{ \"hooks\": { \"PreToolUse\": [{ \"hooks\": [{ \"type\": \"command\", \"command\": \"mine\" }] }] } }\n");
    let init = home.rulebook(&["init", "--harness", "codex", "--harness", "cursor", "--git-hook"], "");
    assert_eq!(init.status.code(), Some(0), "{}", String::from_utf8_lossy(&init.stderr));
    let hooks: Value = serde_json::from_str(&fs::read_to_string(home.project().join(".codex/hooks.json")).unwrap()).unwrap();
    let commands: Vec<String> = hooks["hooks"]["PreToolUse"].as_array().unwrap().iter().flat_map(|entry| entry["hooks"].as_array().unwrap().iter().map(|hook| hook["command"].as_str().unwrap().to_string())).collect();
    assert_eq!(commands.len(), 2);
    assert!(commands[1].ends_with("hook PreToolUse --harness codex"), "{commands:?}");
    assert!(fs::read_to_string(home.project().join(".git/hooks/pre-commit")).unwrap().contains("check --staged"));
    assert!(home.project().join("rulebook.config.ts").exists());
    let ignored = |path: &str| Command::new("git").args(["check-ignore", "-q", path]).current_dir(home.project()).status().unwrap().success();
    assert!(ignored(".cursor/hooks.json") && !ignored(".codex/hooks.json"));
    assert_eq!(home.rulebook(&["init", "--harness", "codex", "--harness", "cursor", "--git-hook"], "").stdout, b"rulebook is already set up here. `rulebook doctor` checks it.\n");
    assert_eq!(home.rulebook(&["uninstall"], "").status.code(), Some(0));
    let left: Value = serde_json::from_str(&fs::read_to_string(home.project().join(".codex/hooks.json")).unwrap()).unwrap();
    assert_eq!(left, json!({ "hooks": { "PreToolUse": [{ "hooks": [{ "type": "command", "command": "mine" }] }] } }));
    assert!(!home.project().join(".git/hooks/pre-commit").exists());
    assert!(!home.project().join(".cursor").exists() && !fs::read_to_string(home.project().join(".git/info/exclude")).unwrap().contains("rulebook"));
}

#[test]
fn doctor_says_the_engine_answers_and_how_much_the_processor_worked_for_it() {
    let home = Home::new();
    let stdout = String::from_utf8(home.rulebook(&["doctor"], "").stdout).unwrap();
    let work = stdout.lines().find_map(|line| line.strip_prefix("✓ the engine answered with ")?.strip_suffix(" ms of work")).unwrap_or_else(|| panic!("{stdout}"));
    assert!(work.parse::<u32>().unwrap() > 0, "{stdout}");
}
