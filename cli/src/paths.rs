use anyhow::{Context, Result};
use std::env;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

const SOCKET_PATH_LIMIT: usize = 100;

pub fn home() -> PathBuf {
    env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}

fn runtime_dir(name: &str) -> Result<PathBuf> {
    let uid = unsafe { libc::getuid() };
    let preferred = env::temp_dir().join(format!("rulebook-{uid}"));
    let dir = if preferred.join(name).as_os_str().len() <= SOCKET_PATH_LIMIT { preferred } else { PathBuf::from("/tmp").join(format!("rulebook-{uid}")) };
    fs::create_dir_all(&dir).with_context(|| format!("create {}", dir.display()))?;
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).with_context(|| format!("make {} private", dir.display()))?;
    Ok(dir.join(name))
}

pub fn socket(engine: &str) -> Result<PathBuf> {
    runtime_dir(&format!("engine-{VERSION}-{engine}.sock"))
}

pub fn server_lock(engine: &str) -> Result<PathBuf> {
    engine_lock(&format!("engine-{VERSION}-{engine}"))
}

pub fn engine_lock(engine_file: &str) -> Result<PathBuf> {
    runtime_dir(&format!("{engine_file}.lock"))
}

pub fn cache_dir() -> PathBuf {
    env::var_os("XDG_CACHE_HOME").map(PathBuf::from).unwrap_or_else(|| home().join(".cache")).join("rulebook")
}
