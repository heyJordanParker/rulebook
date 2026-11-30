use crate::engine;
use anyhow::Result;
use serde_json::{json, Value};
use std::io::Write;
use std::path::Path;
use std::process::ExitCode;

pub fn events(cwd: &Path, all: bool) -> Result<Vec<Value>> {
    Ok(engine::ask("events", &json!({ "cwd": cwd, "all": all }))?.as_array().cloned().unwrap_or_default())
}

pub fn run(cwd: &Path, all: bool, limit: usize, json_output: bool) -> Result<ExitCode> {
    let listed = events(cwd, all)?;
    let shown = &listed[listed.len().saturating_sub(limit)..];
    let mut stdout = std::io::stdout();
    if json_output {
        writeln!(stdout, "{}", serde_json::to_string(shown)?)?;
        return Ok(ExitCode::SUCCESS);
    }
    if shown.is_empty() {
        writeln!(stdout, "No rule refused, asked, warned, shadowed, or was approved {}.", if all { "yet" } else { "in this project yet" })?;
        return Ok(ExitCode::SUCCESS);
    }
    for event in shown {
        let at = event["at"].as_str().unwrap_or("").replace('T', " ");
        let rules = event["rules"].as_array().map(|rules| rules.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(", ")).unwrap_or_default();
        let subject = event["subject"].as_str().unwrap_or("").lines().next().unwrap_or("");
        writeln!(stdout, "{}  {:<8}  {rules}  {subject}", &at[..at.len().min(19)], event["kind"].as_str().unwrap_or(""))?;
    }
    Ok(ExitCode::SUCCESS)
}
