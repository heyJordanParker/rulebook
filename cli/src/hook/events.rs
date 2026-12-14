use super::harness::Harness;
use serde_json::{json, Map, Value};

const SHELL_TOOLS: &[&str] = &[
    "Bash", "bash", "shell", "Shell", "sh", "shell_command", "exec_command", "run_shell_command", "run_terminal_cmd", "run_terminal_command", "run_command", "terminal",
];

const WRITE_TOOLS: &[&str] = &[
    "Write", "Edit", "MultiEdit", "NotebookEdit", "write", "edit", "write_file", "edit_file", "create_file", "replace", "str_replace", "str_replace_editor", "search_replace", "write_to_file", "replace_file_content", "multi_replace_file_content", "create", "patch",
];

const PATCH_TOOLS: &[&str] = &["apply_patch", "ApplyPatch"];

#[derive(Debug, PartialEq)]
pub enum Moment {
    BeforeTool(Value),
    AfterTool(Value),
    Stop { reply: Option<String>, cwd: String, caller: Map<String, Value>, rules: Option<Value>, again: bool },
    Other,
}

pub fn moment(harness: Harness, event: &str, payload: &Value) -> Moment {
    let event = event.replace(['-', '_', '.'], "").to_ascii_lowercase();
    let before = matches!(event.as_str(), "pretooluse" | "beforetool" | "beforeshellexecution" | "preruncommand" | "prewritecode" | "toolcall" | "toolexecutebefore");
    let after = matches!(event.as_str(), "posttooluse" | "posttoolusefailure" | "aftertool" | "aftershellexecution" | "postruncommand" | "toolresult" | "toolexecuteafter");
    let stop = matches!(event.as_str(), "stop" | "afteragent" | "agentstop" | "agentend");
    if before {
        return call_of(harness, &event, payload).map_or(Moment::Other, Moment::BeforeTool);
    }
    if after && harness != Harness::Antigravity {
        let Some(mut record) = call_of(harness, &event, payload) else { return Moment::Other };
        record["success"] = json!(succeeded(&event, payload));
        record["output"] = json!(output_of(payload));
        return Moment::AfterTool(record);
    }
    if stop {
        return stop_of(harness, payload);
    }
    Moment::Other
}

fn succeeded(event: &str, payload: &Value) -> bool {
    let info = payload.get("tool_info").unwrap_or(&Value::Null);
    let response = payload.get("tool_response").unwrap_or(&Value::Null);
    let exit = ["exit_code", "exitCode"].iter().find_map(|key| payload.get(*key).or_else(|| info.get(*key)).or_else(|| response.get(*key))).and_then(Value::as_i64);
    let failed_status = text(payload, &["status"]).is_some_and(|status| status == "error" || status == "failed");
    let errored = ["error"].iter().any(|key| payload.get(*key).or_else(|| response.get(*key)).is_some_and(|error| !error.is_null() && error != &json!("") && error != &json!(false)));
    !event.ends_with("failure") && exit.is_none_or(|code| code == 0) && !failed_status && !errored
}

fn output_of(payload: &Value) -> String {
    let response = payload.get("tool_response").unwrap_or(&Value::Null);
    let mut parts: Vec<String> = Vec::new();
    for value in [response.get("stdout"), response.get("stderr"), response.get("output"), payload.get("output"), payload.get("tool_output"), payload.pointer("/tool_info/output"), payload.get("error")].into_iter().flatten() {
        if let Some(part) = value.as_str() {
            parts.push(part.to_string());
        }
    }
    if let Some(part) = response.as_str() {
        parts.push(part.to_string());
    }
    let joined = parts.join("\n");
    let mut start = joined.len().saturating_sub(64 * 1024);
    while !joined.is_char_boundary(start) {
        start += 1;
    }
    joined[start..].to_string()
}

fn call_of(harness: Harness, event: &str, payload: &Value) -> Option<Value> {
    let (tool, input, cwd) = match harness {
        Harness::Claude | Harness::Codex | Harness::Gemini => (text(payload, &["tool_name"])?, payload.get("tool_input").cloned().unwrap_or(Value::Null), text(payload, &["cwd"])),
        Harness::Cursor if event.ends_with("shellexecution") => ("Bash".to_string(), json!({ "command": text(payload, &["command"])? }), text(payload, &["cwd"])),
        Harness::Cursor => (text(payload, &["tool_name"])?, payload.get("tool_input").cloned().unwrap_or(Value::Null), text(payload, &["cwd"]).or_else(|| first_root(payload))),
        Harness::Copilot => {
            let tool = text(payload, &["toolName", "tool_name"])?;
            let input = match payload.get("toolArgs").or_else(|| payload.get("tool_input")) {
                Some(Value::String(encoded)) => serde_json::from_str(encoded).unwrap_or(Value::Null),
                Some(value) => value.clone(),
                None => Value::Null,
            };
            (tool, input, text(payload, &["cwd"]))
        }
        Harness::Windsurf => {
            let info = payload.get("tool_info")?;
            if event.ends_with("runcommand") {
                ("Bash".to_string(), json!({ "command": text(info, &["command_line"])? }), text(info, &["cwd"]))
            } else {
                ("Edit".to_string(), json!({ "file_path": text(info, &["file_path"])?, "edits": info.get("edits").cloned().unwrap_or(Value::Null) }), text(info, &["cwd"]))
            }
        }
        Harness::Amp => (text(payload, &["tool"])?, payload.get("input").cloned().unwrap_or(Value::Null), text(payload, &["cwd"])),
        Harness::Opencode => (text(payload, &["tool"])?, payload.get("args").cloned().unwrap_or(Value::Null), text(payload, &["cwd"])),
        Harness::Antigravity => {
            let call = payload.get("toolCall")?;
            (text(call, &["name"])?, call.get("args").cloned().unwrap_or(Value::Null), text(payload, &["cwd"]).or_else(|| first_workspace(payload)))
        }
    };
    let cwd = cwd.or_else(|| std::env::current_dir().ok().map(|dir| dir.display().to_string()))?;
    let (tool_name, tool_input) = claude_tool(&tool, &input, &cwd);
    let mut call = Map::new();
    call.insert("tool_name".into(), json!(tool_name));
    call.insert("tool_input".into(), tool_input);
    call.insert("cwd".into(), json!(cwd));
    call.extend(caller_of(payload));
    if let Some(rules) = rules_of(payload) {
        call.insert("rules".into(), rules);
    }
    Some(Value::Object(call))
}

fn caller_of(payload: &Value) -> Map<String, Value> {
    let mut caller = Map::new();
    if let Some(session) = text(payload, &["session_id", "sessionId", "conversation_id", "conversationId", "trajectory_id", "sessionID", "thread_id"]).or_else(|| payload.pointer("/thread/id").and_then(Value::as_str).map(str::to_string)) {
        caller.insert("session_id".into(), json!(session));
    }
    for (from, to) in [("agent_type", "agent_type"), ("agent_id", "agent_id"), ("transcript_path", "transcript_path"), ("transcriptPath", "transcript_path")] {
        if let Some(value) = text(payload, &[from]) {
            caller.insert(to.into(), json!(value));
        }
    }
    caller
}

fn claude_tool(tool: &str, input: &Value, cwd: &str) -> (String, Value) {
    if SHELL_TOOLS.contains(&tool) {
        let command = match input.get("command").or_else(|| input.get("cmd")).or_else(|| input.get("CommandLine")).or_else(|| input.get("command_line")) {
            Some(Value::Array(words)) => Value::Array(words.clone()),
            Some(Value::String(line)) => Value::String(line.clone()),
            _ => Value::String(String::new()),
        };
        return ("Bash".to_string(), json!({ "command": command }));
    }
    if PATCH_TOOLS.contains(&tool) {
        return ("apply_patch".to_string(), input.clone());
    }
    let Some(path) = text(input, &["file_path", "filePath", "path", "target_file", "TargetFile", "Path", "AbsolutePath", "notebook_path"]) else {
        return (tool.to_string(), input.clone());
    };
    if !WRITE_TOOLS.contains(&tool) && !tool.contains("write") && !tool.contains("edit") {
        return (tool.to_string(), input.clone());
    }
    let path = if path.starts_with('/') { path } else { format!("{}/{path}", cwd.trim_end_matches('/')) };
    if let Some(content) = text(input, &["content", "contents", "file_text", "CodeContent", "text"]) {
        return ("Write".to_string(), json!({ "file_path": path, "content": content }));
    }
    let old = text(input, &["old_string", "old_str", "oldString", "oldText", "TargetContent"]);
    let new = text(input, &["new_string", "new_str", "newString", "newText", "ReplacementContent"]);
    if let (Some(old), Some(new)) = (old, new) {
        let replace_all = input.get("replace_all").or_else(|| input.get("replaceAll")).and_then(Value::as_bool).unwrap_or(false);
        return ("Edit".to_string(), json!({ "file_path": path, "old_string": old, "new_string": new, "replace_all": replace_all }));
    }
    if let Some(edits) = input.get("edits").and_then(Value::as_array) {
        return ("MultiEdit".to_string(), json!({ "file_path": path, "edits": edits }));
    }
    ("Write".to_string(), json!({ "file_path": path }))
}

fn stop_of(harness: Harness, payload: &Value) -> Moment {
    let cwd = text(payload, &["cwd"]).or_else(|| first_workspace(payload)).or_else(|| first_root(payload)).or_else(|| std::env::current_dir().ok().map(|dir| dir.display().to_string()));
    let reply = text(payload, &["last_assistant_message", "prompt_response", "message"]).filter(|reply| !reply.trim().is_empty());
    let again = payload.get("stop_hook_active").and_then(Value::as_bool).unwrap_or(false)
        || payload.get("executionNum").and_then(Value::as_u64).is_some_and(|count| count > 0)
        || payload.get("continuationCount").and_then(Value::as_u64).is_some_and(|count| count > 0)
        || payload.get("loop_count").and_then(Value::as_u64).is_some_and(|count| count > 0)
        || (harness == Harness::Amp && text(payload, &["status"]).is_some_and(|status| status != "done"));
    match cwd {
        Some(cwd) => Moment::Stop { reply, cwd, caller: caller_of(payload), rules: rules_of(payload), again },
        None => Moment::Other,
    }
}

fn rules_of(payload: &Value) -> Option<Value> {
    payload.get("rules").filter(|rules| rules.is_object()).cloned()
}

fn text(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| value.get(*key).and_then(Value::as_str).filter(|text| !text.is_empty()).map(str::to_string))
}

fn first_root(payload: &Value) -> Option<String> {
    payload.get("workspace_roots").and_then(Value::as_array).and_then(|roots| roots.first()).and_then(Value::as_str).map(str::to_string)
}

fn first_workspace(payload: &Value) -> Option<String> {
    payload.get("workspacePaths").and_then(Value::as_array).and_then(|roots| roots.first()).and_then(Value::as_str).map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn before(harness: Harness, event: &str, payload: Value) -> Value {
        match moment(harness, event, &payload) {
            Moment::BeforeTool(call) => call,
            other => panic!("{harness:?} {event} read as {other:?}"),
        }
    }

    #[test]
    fn every_harness_shell_call_reaches_the_engine_as_bash() {
        let cases = [
            (Harness::Claude, "PreToolUse", json!({ "tool_name": "Bash", "tool_input": { "command": "npm i" }, "cwd": "/repo", "session_id": "s" })),
            (Harness::Codex, "PreToolUse", json!({ "tool_name": "shell", "tool_input": { "command": ["bash", "-lc", "npm i"] }, "cwd": "/repo", "session_id": "s" })),
            (Harness::Cursor, "beforeShellExecution", json!({ "command": "npm i", "cwd": "/repo", "conversation_id": "s" })),
            (Harness::Gemini, "BeforeTool", json!({ "tool_name": "run_shell_command", "tool_input": { "command": "npm i" }, "cwd": "/repo", "session_id": "s" })),
            (Harness::Copilot, "preToolUse", json!({ "toolName": "bash", "toolArgs": "{\"command\":\"npm i\"}", "cwd": "/repo", "sessionId": "s" })),
            (Harness::Windsurf, "pre_run_command", json!({ "trajectory_id": "s", "tool_info": { "command_line": "npm i", "cwd": "/repo" } })),
            (Harness::Amp, "tool.call", json!({ "thread": { "id": "s" }, "tool": "Bash", "input": { "command": "npm i" }, "cwd": "/repo" })),
            (Harness::Opencode, "tool.execute.before", json!({ "sessionID": "s", "tool": "bash", "args": { "command": "npm i" }, "cwd": "/repo" })),
            (Harness::Antigravity, "PreToolUse", json!({ "conversationId": "s", "cwd": "/repo", "toolCall": { "id": "t", "name": "run_command", "args": { "CommandLine": "npm i" } } })),
        ];
        for (harness, event, payload) in cases {
            let call = before(harness, event, payload);
            assert_eq!((call["tool_name"].as_str(), call["cwd"].as_str(), call["session_id"].as_str()), (Some("Bash"), Some("/repo"), Some("s")), "{harness:?}");
            assert!(call["tool_input"]["command"] == json!("npm i") || call["tool_input"]["command"] == json!(["bash", "-lc", "npm i"]), "{harness:?}");
        }
    }

    #[test]
    fn a_write_carries_its_content_and_an_edit_its_replacement() {
        let write = before(Harness::Gemini, "BeforeTool", json!({ "tool_name": "write_file", "tool_input": { "file_path": "a.md", "content": "x" }, "cwd": "/repo" }));
        assert_eq!(write["tool_input"], json!({ "file_path": "/repo/a.md", "content": "x" }));
        assert_eq!(write["tool_name"], json!("Write"));
        let edit = before(Harness::Gemini, "BeforeTool", json!({ "tool_name": "replace", "tool_input": { "file_path": "/repo/a.md", "old_string": "x", "new_string": "y" }, "cwd": "/repo" }));
        assert_eq!(edit["tool_name"], json!("Edit"));
        let edits = before(Harness::Windsurf, "pre_write_code", json!({ "tool_info": { "file_path": "/repo/a.md", "edits": [{ "old_string": "a", "new_string": "b" }] } }));
        assert_eq!(edits["tool_name"], json!("MultiEdit"));
        let unknown = before(Harness::Cursor, "preToolUse", json!({ "tool_name": "edit_file", "tool_input": { "target_file": "a.md", "code_edit": "..." }, "cwd": "/repo" }));
        assert_eq!(unknown["tool_input"], json!({ "file_path": "/repo/a.md" }));
    }

    #[test]
    fn a_stop_checks_the_last_reply_once() {
        let stop = moment(Harness::Claude, "Stop", &json!({ "last_assistant_message": "Done.", "cwd": "/repo", "session_id": "s", "transcript_path": "/t/s.jsonl", "stop_hook_active": false }));
        let caller = json!({ "session_id": "s", "transcript_path": "/t/s.jsonl" }).as_object().cloned().unwrap_or_default();
        assert_eq!(stop, Moment::Stop { reply: Some("Done.".into()), cwd: "/repo".into(), caller, rules: None, again: false });
        let again = moment(Harness::Claude, "Stop", &json!({ "last_assistant_message": "Done.", "cwd": "/repo", "stop_hook_active": true }));
        assert!(matches!(again, Moment::Stop { again: true, .. }));
    }

    #[test]
    fn a_finished_call_records_whether_it_passed() {
        let passed = moment(Harness::Claude, "PostToolUse", &json!({ "tool_name": "Bash", "tool_input": { "command": "bun test" }, "tool_response": { "stdout": "12 pass", "stderr": "" }, "cwd": "/repo", "session_id": "s" }));
        let Moment::AfterTool(record) = passed else { panic!("{passed:?}") };
        assert_eq!((record["success"].as_bool(), record["output"].as_str()), (Some(true), Some("12 pass\n")));
        let failed = moment(Harness::Claude, "PostToolUseFailure", &json!({ "tool_name": "Bash", "tool_input": { "command": "bun test" }, "error": "Exit code 1", "cwd": "/repo" }));
        assert!(matches!(failed, Moment::AfterTool(record) if record["success"] == json!(false)));
        let cursor = moment(Harness::Cursor, "afterShellExecution", &json!({ "command": "bun test", "exit_code": 1, "output": "1 fail", "cwd": "/repo" }));
        assert!(matches!(cursor, Moment::AfterTool(record) if record["success"] == json!(false) && record["tool_name"] == json!("Bash")));
    }
}
