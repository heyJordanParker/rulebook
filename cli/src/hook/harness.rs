use super::events::Moment;
use super::Answer;
use serde_json::{json, Value};

#[derive(Clone, Copy, Debug, PartialEq, Eq, clap::ValueEnum)]
pub enum Harness {
    Claude,
    Codex,
    Cursor,
    Gemini,
    Copilot,
    Windsurf,
    Amp,
    Opencode,
    Antigravity,
}

#[derive(Debug, PartialEq)]
pub struct Output {
    pub code: u8,
    pub stdout: String,
    pub stderr: String,
}

impl Output {
    pub fn silent() -> Output {
        Output { code: 0, stdout: String::new(), stderr: String::new() }
    }

    pub fn json(value: Value) -> Output {
        Output { code: 0, stdout: value.to_string(), stderr: String::new() }
    }

    pub fn blocked(text: &str) -> Output {
        Output { code: 2, stdout: String::new(), stderr: format!("{text}\n") }
    }
}

pub fn respond(harness: Harness, moment: &Moment, answer: &Answer) -> Output {
    match moment {
        Moment::BeforeTool(_) => before_tool(harness, answer),
        Moment::Stop { again: false, .. } => match &answer.refuse {
            Some(refuse) => stop_block(harness, refuse),
            None => Output::silent(),
        },
        Moment::Stop { again: true, .. } => match (&answer.refuse, harness) {
            (Some(refuse), Harness::Claude | Harness::Codex | Harness::Copilot | Harness::Gemini | Harness::Amp) => Output::json(json!({ "systemMessage": format!("rulebook still refuses this, and the turn ends anyway, because it refused once already.\n\n{refuse}") })),
            _ => Output::silent(),
        },
        Moment::AfterTool(_) | Moment::Other => match harness {
            Harness::Amp | Harness::Gemini | Harness::Opencode => Output::json(json!({})),
            _ => Output::silent(),
        },
    }
}

fn before_tool(harness: Harness, answer: &Answer) -> Output {
    let refuse = answer.refuse.as_deref().or(match harness {
        Harness::Claude | Harness::Cursor => None,
        _ => answer.ask.as_deref(),
    });
    match (harness, refuse, answer.ask.as_deref(), answer.note.as_deref()) {
        (Harness::Claude, refuse, ask, note) => claude(answer, match (refuse, ask, note) {
            (Some(refuse), _, _) => json!({ "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": refuse }),
            (None, Some(ask), _) => json!({ "hookEventName": "PreToolUse", "permissionDecision": "ask", "permissionDecisionReason": ask }),
            (None, None, Some(note)) => json!({ "hookEventName": "PreToolUse", "additionalContext": note }),
            (None, None, None) => Value::Null,
        }),
        (Harness::Codex, Some(refuse), _, _) => Output::blocked(refuse),
        (Harness::Codex, None, _, Some(note)) => Output::json(json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "additionalContext": note } })),
        (Harness::Cursor, Some(refuse), _, _) => Output::json(json!({ "permission": "deny", "user_message": refuse, "agent_message": refuse })),
        (Harness::Cursor, None, Some(ask), _) => Output::json(json!({ "permission": "ask", "user_message": ask, "agent_message": ask })),
        (Harness::Cursor, None, _, note) => Output::json(match note {
            Some(note) => json!({ "permission": "allow", "agent_message": note }),
            None => json!({ "permission": "allow" }),
        }),
        (Harness::Gemini | Harness::Opencode, Some(refuse), _, _) => Output::json(json!({ "decision": "deny", "reason": refuse })),
        (Harness::Gemini, None, _, Some(note)) => Output::json(json!({ "decision": "allow", "systemMessage": note })),
        (Harness::Gemini, None, _, None) => Output::json(json!({})),
        (Harness::Opencode, None, _, Some(note)) => Output::json(json!({ "decision": "allow", "systemMessage": note })),
        (Harness::Opencode, None, _, None) => Output::json(json!({ "decision": "allow" })),
        (Harness::Copilot, Some(refuse), _, _) => Output::json(json!({ "permissionDecision": "deny", "permissionDecisionReason": refuse })),
        (Harness::Copilot, None, _, Some(note)) => Output::json(json!({ "systemMessage": note })),
        (Harness::Windsurf, Some(refuse), _, _) => Output::blocked(refuse),
        (Harness::Windsurf, None, _, Some(note)) => Output { code: 0, stdout: note.to_string(), stderr: String::new() },
        (Harness::Amp, Some(refuse), _, _) => Output::json(json!({ "action": "reject-and-continue", "message": refuse })),
        (Harness::Amp, None, _, Some(note)) => Output::json(json!({ "action": "allow", "systemMessage": note })),
        (Harness::Amp, None, _, None) => Output::json(json!({ "action": "allow" })),
        (Harness::Antigravity, Some(refuse), _, _) => Output::json(json!({ "decision": "deny", "reason": refuse })),
        _ => Output::silent(),
    }
}

fn claude(answer: &Answer, specific: Value) -> Output {
    let mut printed = serde_json::Map::new();
    if !specific.is_null() {
        printed.insert("hookSpecificOutput".into(), specific);
    }
    if !answer.failures.is_empty() {
        printed.insert("systemMessage".into(), json!(answer.failures.join("\n")));
    }
    if printed.is_empty() { Output::silent() } else { Output::json(Value::Object(printed)) }
}

fn stop_block(harness: Harness, refuse: &str) -> Output {
    match harness {
        Harness::Claude | Harness::Codex | Harness::Copilot => Output::json(json!({ "decision": "block", "reason": refuse })),
        Harness::Cursor => Output::json(json!({ "followup_message": refuse })),
        Harness::Gemini => Output::json(json!({ "decision": "deny", "reason": refuse })),
        Harness::Amp => Output::json(json!({ "action": "continue", "userMessage": refuse })),
        Harness::Antigravity => Output::json(json!({ "decision": "continue", "reason": refuse })),
        Harness::Windsurf | Harness::Opencode => Output::silent(),
    }
}

pub fn unchecked(harness: Harness, moment: &Moment, message: &str) -> Output {
    match harness {
        Harness::Claude => Output { code: 1, stdout: String::new(), stderr: format!("{message}\n") },
        Harness::Codex | Harness::Copilot => Output::json(json!({ "systemMessage": message })),
        Harness::Cursor if matches!(moment, Moment::BeforeTool(_)) => Output::json(json!({ "permission": "allow", "user_message": message })),
        Harness::Gemini => Output::json(json!({ "systemMessage": message })),
        Harness::Amp if matches!(moment, Moment::BeforeTool(_)) => Output::json(json!({ "action": "allow", "systemMessage": message })),
        Harness::Opencode if matches!(moment, Moment::BeforeTool(_)) => Output::json(json!({ "decision": "allow", "systemMessage": message })),
        Harness::Amp => Output::json(json!({ "systemMessage": message })),
        _ => Output::silent(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hook::events::moment;

    #[test]
    fn a_refusal_takes_each_harness_own_form() {
        let refused = Answer { refuse: Some("No.".into()), ..Answer::default() };
        let call = Moment::BeforeTool(json!({}));
        assert_eq!(respond(Harness::Claude, &call, &refused).stdout, json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "No." } }).to_string());
        let skipped = Answer { note: Some("Allowed.".into()), failures: vec!["app/x did not run.".into()], ..Answer::default() };
        assert_eq!(respond(Harness::Claude, &call, &skipped).stdout, json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "additionalContext": "Allowed." }, "systemMessage": "app/x did not run." }).to_string());
        assert_eq!(respond(Harness::Cursor, &call, &refused).stdout, json!({ "permission": "deny", "user_message": "No.", "agent_message": "No." }).to_string());
        assert_eq!(respond(Harness::Copilot, &call, &refused).stdout, json!({ "permissionDecision": "deny", "permissionDecisionReason": "No." }).to_string());
        assert_eq!(respond(Harness::Amp, &call, &refused).stdout, json!({ "action": "reject-and-continue", "message": "No." }).to_string());
        assert_eq!(respond(Harness::Windsurf, &call, &refused).code, 2);
        let asked = Answer { ask: Some("Push?".into()), ..Answer::default() };
        assert!(respond(Harness::Claude, &call, &asked).stdout.contains("\"permissionDecision\":\"ask\""));
        assert_eq!(respond(Harness::Gemini, &call, &asked).stdout, json!({ "decision": "deny", "reason": "Push?" }).to_string());
    }

    #[test]
    fn a_refused_reply_takes_each_harness_own_form() {
        let stop = moment(Harness::Claude, "Stop", &json!({ "last_assistant_message": "Done.", "cwd": "/repo" }));
        let refused = Answer { refuse: Some("Reply refused.".into()), ..Answer::default() };
        assert_eq!(respond(Harness::Codex, &stop, &refused).stdout, json!({ "decision": "block", "reason": "Reply refused." }).to_string());
    }
}
