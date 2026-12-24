mod commands;
mod engine;
mod hook;
mod http;
mod paths;

use clap::{CommandFactory, Parser, Subcommand, ValueEnum};
use std::ffi::OsString;
use std::io::Write;
use std::process::ExitCode;

#[derive(Parser)]
#[command(
    name = "rulebook",
    version,
    about = "Checks every file, agent reply, shell command, and tool call against your rules and your project's linters, before it lands.",
    after_help = "A file's rules come from ~/.config/rulebook/rulebook.config.ts and the nearest rulebook.config.ts at or above the file, with every config they extend.\n\nAn agent's write runs only the rules that run always. Every rulebook check runs the manual rules too.\n\nRULEBOOK=0 turns every hook off for one process."
)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    #[command(about = "Check every file a rule covers, every Prompt, and every rule test of this project, or only the files named")]
    Check(Check),
    #[command(about = "Print the rules on in each folder that holds a rulebook.config.ts, with the files they cover, as JSON")]
    Inspect {
        #[arg(value_enum)]
        what: Inspected,
    },
    #[command(about = "Set rulebook up in this project: a config, each harness's hooks, and optionally the git pre-commit hook and a GitHub workflow")]
    Init {
        #[arg(long, value_enum, help = "The harnesses to hook. None hooks every harness this project shows signs of. Claude Code runs rulebook through its mod, so name claude only to hook it without cmod")]
        harness: Vec<hook::Harness>,
        #[arg(long, help = "Run `rulebook check --staged` before every commit")]
        git_hook: bool,
        #[arg(long, help = "Write .github/workflows/rulebook.yml, which runs `rulebook check` on every pull request")]
        ci: bool,
    },
    #[command(about = "Remove every hook, git hook block, and workflow `rulebook init` wrote in this project, and nothing else")]
    Uninstall,
    #[command(about = "Show what rulebook checks in this project: the engine, the hooks, and how often each rule fired")]
    Status {
        #[arg(long)]
        json: bool,
    },
    #[command(about = "List each call a rule refused, asked about, warned on, or shadowed, newest last")]
    Log {
        #[arg(long, default_value_t = 50)]
        limit: usize,
        #[arg(long, help = "Every project, not only this one")]
        all: bool,
        #[arg(long)]
        json: bool,
    },
    #[command(about = "Let one refused command or file write through once, without turning its rule off. Only a person runs it")]
    Approve {
        #[arg(help = "The exact command line, or the file path, as the refusal names it")]
        subject: String,
        #[arg(long, default_value_t = 10, value_name = "MINUTES")]
        within: u64,
    },
    #[command(about = "Check that rulebook works here: the engine, the config, the rules, and every hook")]
    Doctor,
    #[command(about = "Answer one hook event of an agent harness, its payload on stdin")]
    Hook {
        #[arg(help = "The harness's own event name, such as PreToolUse, beforeShellExecution, BeforeTool, or Stop")]
        event: String,
        #[arg(long, value_enum, default_value = "claude")]
        harness: hook::Harness,
    },
    #[command(about = "Print a shell's completion script")]
    Completions {
        #[arg(value_enum)]
        shell: clap_complete::Shell,
    },
    #[command(name = "__run_server", hide = true)]
    RunServer {
        #[arg(long)]
        detached: bool,
    },
}

#[derive(Clone, Copy, ValueEnum)]
enum Inspected {
    Rules,
}

#[derive(clap::Args)]
struct Check {
    #[arg(help = "Files to check. None checks the whole project")]
    files: Vec<OsString>,
    #[arg(long, help = "Check what the next commit records, on the lines it writes. Run it from a git pre-commit hook", conflicts_with_all = ["files", "stdin_file_path", "command"])]
    staged: bool,
    #[arg(long, value_name = "PATH", help = "Check stdin as the text of the file or message at PATH, such as @reply or @command, as an agent's write is checked", conflicts_with_all = ["files", "command"])]
    stdin_file_path: Option<String>,
    #[arg(long, value_name = "LINE", help = "Check one shell command line as an agent's command is checked, without running it", conflicts_with = "files")]
    command: Option<String>,
    #[arg(long, value_name = "BASE", help = "Check the whole project, and fail when a rule is weaker than at BASE, such as origin/main, without a reason in the config", conflicts_with_all = ["files", "staged", "stdin_file_path", "command"])]
    ci: Option<String>,
    #[arg(long, value_enum, default_value = "default")]
    reporter: Reporter,
    #[arg(long, help = "Add a table with the time each rule, linter, and step of the check took, the slowest first")]
    profile_rules: bool,
    #[arg(long, value_name = "NAME", help = "Skip a rule, a plugin or folder of rules, a linter, or every agentic rule with --skip=agentic. Repeat it to skip more")]
    skip: Vec<String>,
}

#[derive(Clone, Copy, PartialEq, Eq, ValueEnum)]
enum Reporter {
    Default,
    Json,
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    match run(cli.command) {
        Ok(code) => code,
        Err(error) => {
            let _ = writeln!(std::io::stderr(), "rulebook: {error:#}");
            ExitCode::from(2)
        }
    }
}

fn run(command: Command) -> anyhow::Result<ExitCode> {
    match command {
        Command::Check(check) => run_check(check),
        Command::Inspect { what: Inspected::Rules } => {
            writeln!(std::io::stdout(), "{}", engine::ask("rules", &serde_json::json!({ "cwd": commands::cwd()? }))?)?;
            Ok(ExitCode::SUCCESS)
        }
        Command::Init { harness, git_hook, ci } => commands::init::run(&commands::cwd()?, &commands::init::Options { harnesses: harness, git_hook, ci }),
        Command::Uninstall => commands::init::run_uninstall(&commands::cwd()?),
        Command::Status { json } => commands::status::run(&commands::cwd()?, json),
        Command::Log { limit, all, json } => commands::log::run(&commands::cwd()?, all, limit, json),
        Command::Approve { subject, within } => commands::approve::run(&commands::cwd()?, &subject, within),
        Command::Doctor => commands::doctor::run(&commands::cwd()?),
        Command::Hook { event, harness } => Ok(hook::run(&event, harness)),
        Command::Completions { shell } => {
            clap_complete::generate(shell, &mut Cli::command(), "rulebook", &mut std::io::stdout());
            Ok(ExitCode::SUCCESS)
        }
        Command::RunServer { detached } => engine::serve(detached),
    }
}

fn run_check(check: Check) -> anyhow::Result<ExitCode> {
    let stdin = match (check.command, check.stdin_file_path) {
        (Some(line), _) => Some(serde_json::json!({ "path": "@command", "text": line })),
        (None, Some(path)) => Some(serde_json::json!({ "path": path, "text": std::io::read_to_string(std::io::stdin())? })),
        (None, None) => None,
    };
    if !check.files.is_empty() || stdin.is_some() {
        let reporter = if check.reporter == Reporter::Json { "json" } else { "default" };
        let mut input = serde_json::json!({ "cwd": commands::cwd()?, "skip": check.skip, "reporter": reporter, "profile-rules": check.profile_rules });
        if let Some(stdin) = stdin {
            input["stdin"] = stdin;
        } else {
            let files = check.files.into_iter().map(|file| file.into_string().map_err(|file| anyhow::anyhow!("{} is not a UTF-8 path", file.to_string_lossy()))).collect::<anyhow::Result<Vec<String>>>()?;
            input["files"] = serde_json::json!(files);
        }
        let checked = engine::ask("check", &input)?;
        let output = checked["output"].as_str().ok_or_else(|| anyhow::anyhow!("the engine answered a check with no output"))?;
        let exit_code = checked["exitCode"].as_u64().ok_or_else(|| anyhow::anyhow!("the engine answered a check with no exit code"))?;
        if !output.is_empty() {
            writeln!(std::io::stdout(), "{output}")?;
        }
        return Ok(ExitCode::from(exit_code.min(255) as u8));
    }
    let mut args: Vec<OsString> = vec!["check".into()];
    if check.reporter == Reporter::Json {
        args.push("--reporter=json".into());
    }
    if check.profile_rules {
        args.push("--profile-rules".into());
    }
    for skipped in &check.skip {
        args.push(format!("--skip={skipped}").into());
    }
    if check.staged {
        args.push("--staged".into());
    }
    if let Some(base) = check.ci {
        args.push(format!("--ci={base}").into());
    }
    engine::run(&args)
}
