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
use std::time::{Duration, Instant, SystemTime};

const DETACHED_IDLE_EXIT_MS: u64 = 30 * 60_000;
const START_LIMIT: Duration = Duration::from_secs(30);
const LOCK_PAUSE: Duration = Duration::from_millis(10);
const ANSWER_LIMIT: Duration = Duration::from_secs(600);

const SERVER_ENVIRONMENT: [&str; 9] = ["HOME", "LANG", "LC_ALL", "LC_CTYPE", "LOGNAME", "PATH", "SHELL", "TMPDIR", "USER"];

#[cfg(embedded_engine)]
const EMBEDDED: Option<(&[u8], &str)> = Some((include_bytes!(env!("RULEBOOK_ENGINE_FILE")), env!("RULEBOOK_ENGINE_HASH")));

#[cfg(not(embedded_engine))]
const EMBEDDED: Option<(&[u8], &str)> = None;

fn command() -> Result<Command> {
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

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Build {
    version: (u64, u64, u64),
    built: u128,
}

impl Build {
    fn own() -> Result<Build> {
        let built = match paths::engine_source() {
            Some(chosen) => newest_source(&chosen)?,
            None => modified(&env::current_exe().context("find the rulebook program")?)?,
        };
        Ok(Build { version: version_of(paths::VERSION), built })
    }
}

struct Holder {
    build: Build,
    pid: i32,
}

impl Holder {
    fn read() -> Result<Option<Holder>> {
        Ok(fs::read_to_string(paths::server_lock()?).ok().and_then(|text| Holder::parse(&text)))
    }

    fn parse(text: &str) -> Option<Holder> {
        let mut fields = text.strip_suffix('\n')?.split(' ');
        let (version, built, pid) = (fields.next()?, fields.next()?, fields.next()?);
        Some(Holder { build: Build { version: version_of(version), built: built.parse().ok()? }, pid: pid.parse().ok()? })
    }

    fn write(mut lock: &File, build: Build) -> Result<()> {
        let (major, minor, patch) = build.version;
        lock.set_len(0).context("write the server's version")?;
        lock.write_all(format!("{major}.{minor}.{patch} {} {}\n", build.built, std::process::id()).as_bytes()).context("write the server's version")
    }
}

fn modified(path: &Path) -> Result<u128> {
    let read = || -> std::io::Result<SystemTime> { fs::metadata(path)?.modified() };
    Ok(read().with_context(|| format!("read when {} was built", path.display()))?.duration_since(SystemTime::UNIX_EPOCH)?.as_nanos())
}

fn newest_source(chosen: &Path) -> Result<u128> {
    let folder = chosen.parent().context("RULEBOOK_ENGINE names a file in a folder")?;
    let mut newest = 0;
    for entry in fs::read_dir(folder).with_context(|| format!("read {}", folder.display()))? {
        newest = newest.max(modified(&entry?.path())?);
    }
    Ok(newest)
}

pub fn is_running() -> Result<bool> {
    Ok(UnixStream::connect(paths::socket()?).is_ok())
}

fn engine_file(hash: &str) -> String {
    format!("engine-{}-{hash}", paths::VERSION)
}

fn program() -> Result<PathBuf> {
    if let Some(chosen) = paths::engine_source() {
        return Ok(chosen);
    }
    let Some((bytes, hash)) = EMBEDDED else {
        bail!("this rulebook was built without its engine. Build it with `cargo xtask dist`, or set RULEBOOK_ENGINE to engine/src/main.ts.");
    };
    let file = paths::cache_dir().join(engine_file(hash));
    if fs::metadata(&file).is_ok_and(|metadata| metadata.len() == bytes.len() as u64) {
        return Ok(file);
    }
    let folder = file.parent().context("the engine has a folder")?;
    fs::create_dir_all(folder).with_context(|| format!("create {}", folder.display()))?;
    let partial = folder.join(format!(".engine-{}.{}", std::process::id(), hash));
    fs::write(&partial, bytes).with_context(|| format!("write {}", partial.display()))?;
    fs::set_permissions(&partial, fs::Permissions::from_mode(0o755))?;
    fs::rename(&partial, &file).with_context(|| format!("move the engine to {}", file.display()))?;
    prune(folder, paths::VERSION);
    Ok(file)
}

fn prune(folder: &Path, version: &str) {
    let Ok(entries) = fs::read_dir(folder) else { return };
    let names: Vec<String> = entries.filter_map(|entry| entry.ok()).map(|entry| entry.file_name().to_string_lossy().into_owned()).collect();
    let own = version_of(version);
    let mut held_versions = Vec::new();
    let mut doomed = Vec::new();
    for name in &names {
        if let Some(rest) = name.strip_prefix("engine-") {
            let Some((engine_version, _)) = rest.split_once('-') else { continue };
            if is_held(name) {
                held_versions.push(engine_version.to_string());
            } else if version_of(engine_version) < own {
                doomed.push(name.clone());
                if let Ok(lock) = paths::engine_lock(name) {
                    let _ = fs::remove_file(lock);
                }
            }
        } else if let Some(pid) = name.strip_prefix(".engine-").and_then(|rest| rest.split_once('.')).and_then(|(pid, _)| pid.parse::<i32>().ok()) {
            if unsafe { libc::kill(pid, 0) } != 0 && std::io::Error::last_os_error().raw_os_error() == Some(libc::ESRCH) {
                doomed.push(name.clone());
            }
        }
    }
    for name in &names {
        if version_of(name) != (0, 0, 0) && version_of(name) < own && !held_versions.contains(name) {
            doomed.push(name.clone());
        }
    }
    for name in doomed {
        let path = folder.join(&name);
        let removed = if path.is_dir() { fs::remove_dir_all(&path) } else { fs::remove_file(&path) };
        if let Err(error) = removed {
            eprintln!("rulebook could not delete {} from its cache: {error}", path.display());
        }
    }
}

fn version_of(name: &str) -> (u64, u64, u64) {
    let mut parts = name.split('.').map(|part| part.parse::<u64>());
    match (parts.next(), parts.next(), parts.next(), parts.next()) {
        (Some(Ok(major)), Some(Ok(minor)), Some(Ok(patch)), None) => (major, minor, patch),
        _ => (0, 0, 0),
    }
}

fn is_held(engine_file: &str) -> bool {
    let Ok(path) = paths::engine_lock(engine_file) else { return false };
    let Ok(lock) = OpenOptions::new().write(true).open(path) else { return false };
    !try_lock(&lock)
}

pub fn run(args: &[OsString]) -> Result<ExitCode> {
    let status = command()?.args(args).status().context("start the rulebook engine")?;
    Ok(ExitCode::from(status.code().map_or(2, |code| code.clamp(0, 255) as u8)))
}

pub fn serve(detached: bool) -> Result<ExitCode> {
    let socket = paths::socket()?;
    let Some(lock) = server_lock(&socket, detached)? else { return Ok(ExitCode::SUCCESS) };
    keep_across_exec(&lock)?;
    let engine_lock = match (paths::engine_source(), EMBEDDED) {
        (None, Some((_, hash))) => Some(open_lock(&paths::engine_lock(&engine_file(hash))?)?),
        _ => None,
    };
    if let Some(engine_lock) = &engine_lock {
        try_lock(engine_lock);
        keep_across_exec(engine_lock)?;
    }
    let mut command = command()?;
    command.arg("__run_server").arg("--socket").arg(&socket).current_dir("/");
    for (name, _) in env::vars_os().filter(|(name, _)| !is_server_environment(name)) {
        command.env_remove(name);
    }
    if detached {
        let idle = env::var("RULEBOOK_IDLE_EXIT_MS").ok().filter(|value| value.parse::<u64>().is_ok_and(|ms| ms > 0)).unwrap_or_else(|| DETACHED_IDLE_EXIT_MS.to_string());
        command.arg("--idle-exit").arg(idle);
    }
    Err(command.exec()).context("start the rulebook engine")
}

fn server_lock(socket: &Path, detached: bool) -> Result<Option<File>> {
    let own = Build::own()?;
    let lock = open_lock(&paths::server_lock()?)?;
    let mut ended = None;
    while !try_lock(&lock) {
        match Holder::read()? {
            Some(holder) if holder.build < own => {
                if ended != Some(holder.pid) {
                    unsafe { libc::kill(holder.pid, libc::SIGTERM) };
                    ended = Some(holder.pid);
                }
                thread::sleep(LOCK_PAUSE);
            }
            Some(_) => {
                let mut stdout = std::io::stdout();
                writeln!(stdout, "unix:{}", socket.display())?;
                stdout.flush()?;
                if detached {
                    return Ok(None);
                }
                wait_for_lock(&lock)?;
                break;
            }
            None => thread::sleep(LOCK_PAUSE),
        }
    }
    Holder::write(&lock, own)?;
    Ok(Some(lock))
}

fn open_lock(path: &Path) -> Result<File> {
    OpenOptions::new().create(true).truncate(false).write(true).open(path).with_context(|| format!("open {}", path.display()))
}

pub fn ask(question: &str, input: &Value) -> Result<Value> {
    let stream = connect(&paths::socket()?)?;
    let environment: Map<String, Value> = env::vars().map(|(name, value)| (name, Value::String(value))).collect();
    let body = json!({ "input": input, "environment": environment }).to_string();
    let response = http::post(stream, &format!("/{question}"), &body, ANSWER_LIMIT)?;
    if response.status != 200 {
        bail!("{}", response.body.trim());
    }
    serde_json::from_str(&response.body).context("the rulebook engine answered something other than JSON")
}

fn connect(socket: &Path) -> Result<UnixStream> {
    let own = Build::own()?;
    if Holder::read()?.is_none_or(|holder| holder.build >= own) {
        if let Ok(stream) = UnixStream::connect(socket) {
            return Ok(stream);
        }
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

    #[test]
    fn an_edited_engine_source_is_a_newer_build() {
        let dir = tempfile::tempdir().unwrap();
        let main = dir.path().join("main.ts");
        fs::write(&main, "x").unwrap();
        fs::write(dir.path().join("questions.ts"), "y").unwrap();
        let before = newest_source(&main).unwrap();
        let edited = File::options().write(true).open(dir.path().join("questions.ts")).unwrap();
        edited.set_modified(SystemTime::now() + Duration::from_secs(5)).unwrap();
        assert!(newest_source(&main).unwrap() > before);
    }

    #[test]
    fn a_higher_version_is_newer_than_a_later_build_of_a_lower_one() {
        let build = |text: &str| Holder::parse(text).unwrap().build;
        assert!(build("0.19.0 1 7\n") > build("0.18.9 2 7\n"));
        assert!(build("0.19.0 2 7\n") > build("0.19.0 1 7\n"));
        assert!(Holder::parse("0.19.0 1").is_none());
    }

    #[test]
    fn an_unpack_deletes_only_older_versions_no_server_holds() {
        let cache = tempfile::tempdir().unwrap();
        let pid = std::process::id();
        let held = format!("engine-0.1.0-held{pid}");
        let lock = OpenOptions::new().create(true).truncate(false).write(true).open(paths::engine_lock(&held).unwrap()).unwrap();
        assert!(try_lock(&lock));
        let mut finished = Command::new("true").spawn().unwrap();
        let dead = finished.id();
        finished.wait().unwrap();
        let files = [held.as_str(), "engine-0.1.0-idle", "engine-0.2.0-idle", "engine-0.3.0-own", "engine-0.3.0-rebuilt", "engine-0.4.0-newer", "notes"];
        for name in files {
            fs::write(cache.path().join(name), "x").unwrap();
        }
        let partials = [format!(".engine-{dead}.gone"), format!(".engine-{pid}.writing")];
        for name in &partials {
            fs::write(cache.path().join(name), "x").unwrap();
        }
        for version in ["0.1.0", "0.2.0", "0.3.0", "0.4.0"] {
            fs::create_dir(cache.path().join(version)).unwrap();
            fs::write(cache.path().join(version).join("linters"), "x").unwrap();
        }
        prune(cache.path(), "0.3.0");
        let mut left: Vec<String> = fs::read_dir(cache.path()).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned()).collect();
        left.sort();
        let mut expected = vec![held.clone(), partials[1].clone(), "0.1.0".into(), "0.3.0".into(), "0.4.0".into(), "engine-0.3.0-own".into(), "engine-0.3.0-rebuilt".into(), "engine-0.4.0-newer".into(), "notes".into()];
        expected.sort();
        assert_eq!(left, expected);
        drop(lock);
        fs::remove_file(paths::engine_lock(&held).unwrap()).unwrap();
    }
}
