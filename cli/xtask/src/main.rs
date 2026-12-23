use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};

const GLIBC: &str = "2.17";

const PLATFORMS: &[(&str, &str)] = &[
    ("darwin-arm64", "aarch64-apple-darwin"),
    ("darwin-x64", "x86_64-apple-darwin"),
    ("linux-arm64", "aarch64-unknown-linux-gnu"),
    ("linux-x64", "x86_64-unknown-linux-gnu"),
];

fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        Some("dist") => match dist() {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("xtask dist: {error}");
                ExitCode::FAILURE
            }
        },
        Some(other) => {
            eprintln!("xtask: unknown task `{other}` (known: dist)");
            ExitCode::from(2)
        }
        None => {
            eprintln!("xtask: missing task (known: dist)");
            ExitCode::from(2)
        }
    }
}

fn dist() -> Result<(), String> {
    let platforms = requested_platforms()?;
    if platforms.iter().any(|(platform, _)| platform.starts_with("darwin")) && std::env::consts::OS != "macos" {
        return Err(format!("the macOS files build only on a Mac, and this is {}. Run cargo xtask dist on a Mac.", std::env::consts::OS));
    }
    if platforms.iter().any(|(platform, _)| platform.starts_with("linux")) {
        require_cross_toolchain()?;
    }
    let root = crate_root();
    let engine = root.parent().expect("cli/ sits inside the rulebook repository").join("engine");
    let target_dir = root.join(".target");
    let output = root.join("dist");
    let _ = fs::remove_dir_all(&output);
    fs::create_dir_all(&output).map_err(|error| format!("create {}: {error}", output.display()))?;

    let total = platforms.len() * 2;
    let names = platforms.iter().map(|(platform, _)| *platform).collect::<Vec<_>>().join(" ");
    println!("progress 0 {total} Building the rulebook engine for {names}");
    build_engine(&engine, &names)?;
    for (done, (platform, target)) in platforms.iter().enumerate() {
        println!("progress {} {total} Building rulebook for {platform}", platforms.len() + done);
        let engine_file = engine.join("dist").join(format!("engine-{platform}"));
        build(&root, &target_dir, target, &engine_file)?;
        let built = target_dir.join(target).join("release/rulebook");
        let file = output.join(format!("rulebook-{platform}"));
        fs::copy(&built, &file).map_err(|error| format!("copy {} to {}: {error}", built.display(), file.display()))?;
        fs::File::options()
            .write(true)
            .open(&file)
            .and_then(|copy| copy.set_modified(std::time::SystemTime::now()))
            .map_err(|error| format!("date {} to this build: {error}", file.display()))?;
    }
    println!("progress {total} {total} Built rulebook for {}", names.replace(' ', ", "));
    Ok(())
}

fn requested_platforms() -> Result<Vec<(&'static str, &'static str)>, String> {
    let Ok(machines) = std::env::var("CMOD_MACHINES") else {
        return Ok(PLATFORMS.to_vec());
    };
    machines
        .split_whitespace()
        .map(|machine| {
            PLATFORMS.iter().find(|(platform, _)| *platform == machine).copied().ok_or_else(|| {
                let known = PLATFORMS.iter().map(|(platform, _)| *platform).collect::<Vec<_>>().join(", ");
                format!("CMOD_MACHINES names {machine}, which rulebook does not build. It builds {known}.")
            })
        })
        .collect()
}

fn build_engine(engine: &Path, machines: &str) -> Result<(), String> {
    let status = Command::new("bun")
        .args(["run", "build"])
        .current_dir(engine)
        .env("CMOD_MACHINES", machines)
        .stdout(Stdio::null())
        .status()
        .map_err(|error| format!("run bun run build in {}: {error}", engine.display()))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("bun run build failed in {}", engine.display()))
    }
}

fn build(root: &Path, target_dir: &Path, target: &str, engine_file: &Path) -> Result<(), String> {
    let (subcommand, triple) = if target.contains("linux") { ("zigbuild", format!("{target}.{GLIBC}")) } else { ("build", target.to_string()) };
    let status = rustup_cargo()
        .args([subcommand, "--release", "--locked", "--manifest-path"])
        .arg(root.join("Cargo.toml"))
        .args(["--package", "rulebook", "--target", &triple, "--target-dir"])
        .arg(target_dir)
        .env("RULEBOOK_ENGINE_FILE", engine_file)
        .stdout(Stdio::null())
        .status()
        .map_err(|error| format!("run cargo {subcommand} for {target}: {error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("cargo {subcommand} failed for {target}"))
    }
}

fn require_cross_toolchain() -> Result<(), String> {
    let runs = |command: &mut Command| command.stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|status| status.success());
    let zig = runs(Command::new("zig").arg("version"));
    let zigbuild = runs(rustup_cargo().args(["zigbuild", "--help"]));
    if zig && zigbuild {
        return Ok(());
    }
    let mut missing = String::new();
    if !zig {
        missing.push_str("  ✗ zig\n    install: brew install zig\n");
    }
    if !zigbuild {
        missing.push_str("  ✗ cargo-zigbuild\n    install: cargo install cargo-zigbuild\n");
    }
    Err(format!("the Linux files cross-compile with zig.\n\nMissing:\n{missing}\nThen run cargo xtask dist again."))
}

fn rustup_cargo() -> Command {
    let rustc = Command::new("rustup").args(["which", "--toolchain", "stable", "rustc"]).stderr(Stdio::null()).output();
    match rustc {
        Ok(found) if found.status.success() => {
            let mut command = Command::new("rustup");
            command.args(["run", "stable", "cargo"]).env("RUSTC", String::from_utf8_lossy(&found.stdout).trim());
            command
        }
        _ => Command::new("cargo"),
    }
}

fn crate_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().expect("the xtask package sits inside the rulebook crate").to_path_buf()
}
