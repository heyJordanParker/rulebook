use super::{git_path, init, repo_root};
use crate::{engine, paths};
use anyhow::Result;
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::Path;
use std::process::ExitCode;
use std::time::Instant;

pub fn run(cwd: &Path) -> Result<ExitCode> {
    let root = repo_root(cwd)?;
    let mut stdout = std::io::stdout();
    let mut problems = 0;
    let mut report = |ok: bool, what: String, fix: &str| -> Result<()> {
        writeln!(stdout, "{} {what}", if ok { "✓" } else { "✗" })?;
        if !ok {
            problems += 1;
            if !fix.is_empty() {
                writeln!(stdout, "    {fix}")?;
            }
        }
        Ok(())
    };
    report(true, format!("rulebook {} at {}", paths::VERSION, std::env::current_exe()?.display()), "")?;
    let started = Instant::now();
    match engine::ask("rules", &json!({ "cwd": root })) {
        Ok(listing) => {
            report(true, format!("the engine answered in {} ms", started.elapsed().as_millis()), "")?;
            let count: usize = listing["folders"].as_array().into_iter().flatten().map(|folder| folder["rules"].as_array().map_or(0, Vec::len)).sum();
            report(count > 0, format!("{count} rules are on in this project"), "`rulebook init` writes a rulebook.config.ts that extends recommended.")?;
            for failure in listing["failures"].as_array().into_iter().flatten().filter_map(Value::as_str) {
                report(false, failure.to_string(), "")?;
            }
        }
        Err(error) => report(false, format!("the engine did not answer: {error:#}"), "`rulebook check` shows the error in full.")?,
    }
    for harness in init::detected(&root) {
        report(init::installed(&root, harness), format!("{} hooks in {}", init::name(harness), init::hooks_file(harness)), &format!("`rulebook init --harness {}` installs them.", init::harness_arg(harness)))?;
    }
    let hook = git_path(&root, "hooks/pre-commit")?;
    report(fs::read_to_string(&hook).is_ok_and(|text| text.contains("check --staged")), format!("{} runs `rulebook check --staged`", hook.display()), "`rulebook init --git-hook` adds it.")?;
    writeln!(stdout, "\n{}", if problems == 0 { "Everything is set up.".to_string() } else { format!("{problems} {} to fix.", if problems == 1 { "thing" } else { "things" }) })?;
    Ok(if problems == 0 { ExitCode::SUCCESS } else { ExitCode::from(1) })
}
