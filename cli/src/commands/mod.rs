pub mod approve;
pub mod doctor;
pub mod init;
pub mod log;
pub mod status;

use anyhow::{bail, Context, Result};
use std::path::{Path, PathBuf};
use std::process::Command;

pub fn cwd() -> Result<PathBuf> {
    std::env::current_dir().context("read the working folder")
}

pub fn repo_root(cwd: &Path) -> Result<PathBuf> {
    let output = Command::new("git").args(["rev-parse", "--show-toplevel"]).current_dir(cwd).output().context("run git")?;
    Ok(if output.status.success() { PathBuf::from(String::from_utf8_lossy(&output.stdout).trim()) } else { cwd.to_path_buf() })
}

pub fn git_path(root: &Path, path: &str) -> Result<PathBuf> {
    let output = Command::new("git").args(["rev-parse", "--path-format=absolute", "--git-path", path]).current_dir(root).output().context("run git")?;
    if !output.status.success() {
        bail!("{} is not inside a git repository", root.display());
    }
    Ok(PathBuf::from(String::from_utf8_lossy(&output.stdout).trim()))
}
