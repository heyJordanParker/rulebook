use crate::engine;
use anyhow::{Context, Result};
use serde_json::json;
use std::io::Write;
use std::path::Path;
use std::process::ExitCode;

pub fn run(cwd: &Path, subject: &str, minutes: u64) -> Result<ExitCode> {
    let approval = engine::ask("approve", &json!({ "cwd": cwd, "subject": subject, "minutes": minutes }))?;
    let subject = approval["subject"].as_str().context("the engine named no approved subject")?;
    writeln!(std::io::stdout(), "rulebook allows {subject} once in the next {minutes} minutes, whatever rule refuses it.")?;
    Ok(ExitCode::SUCCESS)
}
