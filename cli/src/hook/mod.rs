mod events;
mod harness;

use crate::engine;
use anyhow::{Context, Result};
use events::{moment, Moment};
pub use harness::Harness;
use harness::{respond, unchecked, Output};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::process::ExitCode;

#[derive(Debug, Default, PartialEq)]
pub struct Answer {
    pub refuse: Option<String>,
    pub ask: Option<String>,
    pub note: Option<String>,
    pub failures: Vec<String>,
}

impl Answer {
    pub fn of(value: &Value) -> Answer {
        let text = |key: &str| value.get(key).and_then(Value::as_str).map(str::to_string);
        let failures = value.get("failures").and_then(Value::as_array).map(|failures| failures.iter().filter_map(Value::as_str).map(str::to_string).collect()).unwrap_or_default();
        Answer { refuse: text("refuse"), ask: text("ask"), note: text("note"), failures }
    }
}

pub fn run(event: &str, harness: Harness) -> ExitCode {
    if std::env::var("RULEBOOK").is_ok_and(|value| value == "0") {
        return ExitCode::SUCCESS;
    }
    let output = match read_input() {
        Ok(payload) => {
            let moment = moment(harness, event, &payload);
            match answer(&moment) {
                Ok(answer) => respond(harness, &moment, &answer),
                Err(error) => unchecked(harness, &moment, &format!("rulebook did not check this: {error:#}")),
            }
        }
        Err(error) => unchecked(harness, &Moment::Other, &format!("rulebook did not check this: {error:#}")),
    };
    emit(&output)
}

fn answer(moment: &Moment) -> Result<Answer> {
    match moment {
        Moment::BeforeTool(call) => engine::ask("call", call).map(|value| Answer::of(&value)),
        Moment::AfterTool(record) => engine::ask("record", record).map(|_| Answer::default()),
        Moment::Other => Ok(Answer::default()),
        Moment::Stop { reply, cwd, session, rules, .. } => {
            let question = |mut input: Value| {
                if let Some(rules) = rules {
                    input["rules"] = rules.clone();
                }
                input
            };
            if let Some(reply) = reply {
                let checked = Answer::of(&engine::ask("text", &question(json!({ "name": "@reply", "text": reply, "cwd": cwd, "session_id": session })))?);
                if checked.refuse.is_some() {
                    return Ok(checked);
                }
            }
            engine::ask("finish", &question(json!({ "cwd": cwd, "session_id": session }))).map(|value| Answer::of(&value))
        }
    }
}

fn read_input() -> Result<Value> {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).context("read the hook's input")?;
    serde_json::from_str(&text).context("the hook's input is not JSON")
}

fn emit(output: &Output) -> ExitCode {
    if !output.stdout.is_empty() {
        let _ = writeln!(std::io::stdout(), "{}", output.stdout);
    }
    if !output.stderr.is_empty() {
        let _ = write!(std::io::stderr(), "{}", output.stderr);
    }
    ExitCode::from(output.code)
}
