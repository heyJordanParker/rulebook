use crate::{http, paths};
use anyhow::{bail, Context, Result};
use serde_json::{json, Map, Value};
use std::env;
use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::os::fd::AsRawFd;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::UnixStream;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const DETACHED_IDLE_EXIT_MS: u64 = 30 * 60_000;
const START_LIMIT: Duration = Duration::from_secs(30);
const ANSWER_LIMIT: Duration = Duration::from_secs(600);

const SERVER_ENVIRONMENT: [&str; 9] = ["HOME", "LANG", "LC_ALL", "LC_CTYPE", "LOGNAME", "PATH", "SHELL", "TMPDIR", "USER"];

#[cfg(embedded_engine)]
const EMBEDDED: Option<(&[u8], &str)> = Some((include_bytes!(env!("RULEBOOK_ENGINE_FILE")), env!("RULEBOOK_ENGINE_HASH")));

#[cfg(not(embedded_engine))]
const EMBEDDED: Option<(&[u8], &str)> = None;

pub fn command() -> Result<Command> {
    let program = program()?;
    let mut command = if program.extension().is_some_and(|extension| extension == "ts") {
        let mut bun = Command::new("bun");
        bun.arg(&program);
        bun
    } else {
        Command::new(&program)
    };
    command.env("RULEBOOK_PROGRAM", env::current_exe().unwrap_or_else(|_| PathBuf::from("rulebook")));
    Ok(command)
}

fn chosen() -> Option<PathBuf> {
    env::var_os("RULEBOOK_ENGINE").filter(|value| !value.is_empty()).map(PathBuf::from)
}

pub fn identity() -> Result<String> {
    let Some(chosen) = chosen() else {
        let (_, hash) = EMBEDDED.context("this rulebook was built without its engine. Build it with `cargo xtask dist`, or set RULEBOOK_ENGINE to engine/src/main.ts.")?;
        return Ok(hash.to_string());
    };
    source_identity(&chosen)
}

fn source_identity(chosen: &Path) -> Result<String> {
    let folder = chosen.parent().context("RULEBOOK_ENGINE names a file in a folder")?;
    let mut sources: Vec<(String, u128)> = Vec::new();
    for entry in fs::read_dir(folder).with_context(|| format!("read {}", folder.display()))? {
        let entry = entry?;
        let modified = entry.metadata()?.modified()?.duration_since(std::time::UNIX_EPOCH)?.as_nanos();
        sources.push((entry.file_name().to_string_lossy().into_owned(), modified));
    }
    sources.sort();
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    std::hash::Hash::hash(&(chosen.display().to_string(), sources), &mut hasher);
    Ok(format!("dev{:016x}", std::hash::Hasher::finish(&hasher)))
}

pub fn is_running() -> Result<bool> {
    Ok(UnixStream::connect(paths::socket(&identity()?)?).is_ok())
}

fn program() -> Result<PathBuf> {
    if let Some(chosen) = chosen() {
        return Ok(chosen);
    }
    let Some((bytes, hash)) = EMBEDDED else {
        bail!("this rulebook was built without its engine. Build it with `cargo xtask dist`, or set RULEBOOK_ENGINE to engine/src/main.ts.");
    };
    let file = paths::cache_dir().join(format!("engine-{}-{hash}", paths::VERSION));
    if fs::metadata(&file).is_ok_and(|metadata| metadata.len() == bytes.len() as u64) {
        return Ok(file);
    }
    let folder = file.parent().context("the engine has a folder")?;
    fs::create_dir_all(folder).with_context(|| format!("create {}", folder.display()))?;
    let partial = folder.join(format!(".engine-{}.{}", std::process::id(), hash));
    fs::write(&partial, bytes).with_context(|| format!("write {}", partial.display()))?;
    fs::set_permissions(&partial, fs::Permissions::from_mode(0o755))?;
    fs::rename(&partial, &file).with_context(|| format!("move the engine to {}", file.display()))?;
    Ok(file)
}

pub fn run(args: &[OsString]) -> Result<ExitCode> {
    let status = command()?.args(args).status().context("start the rulebook engine")?;
    Ok(ExitCode::from(status.code().map_or(2, |code| code.clamp(0, 255) as u8)))
}

pub fn serve(detached: bool) -> Result<ExitCode> {
    let engine = identity()?;
    let socket = paths::socket(&engine)?;
    let lock = OpenOptions::new().create(true).truncate(false).write(true).open(paths::server_lock(&engine)?)?;
    if !try_lock(&lock) {
        let mut stdout = std::io::stdout();
        writeln!(stdout, "unix:{}", socket.display())?;
        stdout.flush()?;
        if detached {
            return Ok(ExitCode::SUCCESS);
        }
        wait_for_lock(&lock)?;
    }
    keep_across_exec(&lock)?;
    let mut command = command()?;
    command.arg("__run_server").arg("--socket").arg(&socket);
    for (name, _) in env::vars_os().filter(|(name, _)| !is_server_environment(name)) {
        command.env_remove(name);
    }
    if detached {
        let idle = env::var("RULEBOOK_IDLE_EXIT_MS").ok().filter(|value| value.parse::<u64>().is_ok_and(|ms| ms > 0)).unwrap_or_else(|| DETACHED_IDLE_EXIT_MS.to_string());
        command.arg("--idle-exit").arg(idle);
    }
    Err(command.exec()).context("start the rulebook engine")
}

pub fn ask(question: &str, input: &Value) -> Result<Value> {
    let socket = paths::socket(&identity()?)?;
    let stream = connect(&socket)?;
    let environment: Map<String, Value> = env::vars().map(|(name, value)| (name, Value::String(value))).collect();
    let body = json!({ "input": input, "environment": environment }).to_string();
    let response = http::post(stream, &format!("/{question}"), &body, ANSWER_LIMIT)?;
    if response.status != 200 {
        bail!("{}", response.body.trim());
    }
    serde_json::from_str(&response.body).context("the rulebook engine answered something other than JSON")
}

fn connect(socket: &Path) -> Result<UnixStream> {
    if let Ok(stream) = UnixStream::connect(socket) {
        return Ok(stream);
    }
    start_detached()?;
    let started = Instant::now();
    let mut pause = Duration::from_millis(5);
    loop {
        if let Ok(stream) = UnixStream::connect(socket) {
            return Ok(stream);
        }
        if started.elapsed() > START_LIMIT {
            bail!("the rulebook engine did not start within {} seconds at {}", START_LIMIT.as_secs(), socket.display());
        }
        thread::sleep(pause);
        pause = (pause * 2).min(Duration::from_millis(200));
    }
}

fn start_detached() -> Result<()> {
    let mut command = Command::new(env::current_exe().context("find the rulebook program")?);
    command.args(["__run_server", "--detached"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    unsafe {
        command.pre_exec(|| {
            libc::setsid();
            Ok(())
        });
    }
    let mut child = command.spawn().context("start the rulebook engine")?;
    let stdout = child.stdout.take().context("read the rulebook engine's address")?;
    let mut address = String::new();
    BufReader::new(stdout).read_line(&mut address).context("read the rulebook engine's address")?;
    Ok(())
}

fn is_server_environment(name: &std::ffi::OsStr) -> bool {
    let name = name.to_string_lossy();
    SERVER_ENVIRONMENT.contains(&name.as_ref()) || name.starts_with("RULEBOOK_") || name.starts_with("XDG_")
}

fn try_lock(file: &File) -> bool {
    unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) == 0 }
}

fn wait_for_lock(file: &File) -> Result<()> {
    if unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX) } == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error()).context("wait for the running rulebook engine")
    }
}

fn keep_across_exec(file: &File) -> Result<()> {
    let fd = file.as_raw_fd();
    let flags = unsafe { libc::fcntl(fd, libc::F_GETFD) };
    if flags < 0 || unsafe { libc::fcntl(fd, libc::F_SETFD, flags & !libc::FD_CLOEXEC) } < 0 {
        return Err(std::io::Error::last_os_error()).context("hand the engine lock to the engine");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    #[test]
    fn an_engine_source_edit_names_a_new_server() {
        let dir = tempfile::tempdir().unwrap();
        let main = dir.path().join("main.ts");
        fs::write(&main, "x").unwrap();
        fs::write(dir.path().join("questions.ts"), "y").unwrap();
        let before = source_identity(&main).unwrap();
        assert_eq!(source_identity(&main).unwrap(), before);
        let edited = File::options().write(true).open(dir.path().join("questions.ts")).unwrap();
        edited.set_modified(SystemTime::now() + Duration::from_secs(5)).unwrap();
        assert_ne!(source_identity(&main).unwrap(), before);
    }
}
