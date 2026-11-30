use super::{init, log, repo_root};
use crate::hook::Harness;
use crate::{engine, paths};
use anyhow::Result;
use clap::ValueEnum;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::io::Write;
use std::path::Path;
use std::process::ExitCode;

pub fn run(cwd: &Path, json_output: bool) -> Result<ExitCode> {
    let root = repo_root(cwd)?;
    let running = engine::is_running()?;
    let listed = log::events(cwd, false)?;
    let mut kinds: BTreeMap<String, usize> = BTreeMap::new();
    let mut fired: BTreeMap<(String, String), usize> = BTreeMap::new();
    for event in &listed {
        let kind = event["kind"].as_str().unwrap_or("").to_string();
        *kinds.entry(kind.clone()).or_default() += 1;
        for rule in event["rules"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            *fired.entry((kind.clone(), rule.to_string())).or_default() += 1;
        }
    }
    let hooked: Vec<&str> = Harness::value_variants().iter().filter(|harness| init::installed(&root, **harness)).map(|harness| init::name(*harness)).collect();
    if json_output {
        let rules: Vec<Value> = fired.iter().map(|((kind, rule), count)| json!({ "kind": kind, "rule": rule, "count": count })).collect();
        writeln!(std::io::stdout(), "{}", json!({ "root": root, "engine": { "running": running }, "hooks": hooked, "events": kinds, "rules": rules }))?;
        return Ok(ExitCode::SUCCESS);
    }
    let count = |kind: &str| kinds.get(kind).copied().unwrap_or(0);
    let mut out = format!("rulebook {} in {}\n\n", paths::VERSION, root.display());
    out.push_str(&format!("Engine: {}\n", if running { "running" } else { "starts on the next check" }));
    out.push_str(&format!("Hooks: {}\n", if hooked.is_empty() { "none in this project. `rulebook init` installs them.".to_string() } else { hooked.join(", ") }));
    out.push_str(&format!("\nSince the first check: {} refused, {} asked, {} warned, {} shadow, {} approved\n", count("refused"), count("asked"), count("warned"), count("shadow"), count("approved")));
    let mut ranked: Vec<(&(String, String), &usize)> = fired.iter().filter(|((kind, _), _)| kind == "refused" || kind == "shadow").collect();
    ranked.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    if !ranked.is_empty() {
        out.push_str("\nRules that fired most:\n");
        for ((kind, rule), count) in ranked.iter().take(10) {
            out.push_str(&format!("  {count:>4}  {rule}{}\n", if kind == "shadow" { "  (shadow: would refuse at error)" } else { "" }));
        }
    }
    write!(std::io::stdout(), "{out}")?;
    Ok(ExitCode::SUCCESS)
}
