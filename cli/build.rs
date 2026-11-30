use sha2::{Digest, Sha256};
use std::env;
use std::fs;

fn main() {
    println!("cargo::rustc-check-cfg=cfg(embedded_engine)");
    println!("cargo::rerun-if-env-changed=RULEBOOK_ENGINE_FILE");
    let Ok(file) = env::var("RULEBOOK_ENGINE_FILE") else {
        return;
    };
    let bytes = fs::read(&file).unwrap_or_else(|error| panic!("RULEBOOK_ENGINE_FILE names {file}, which rulebook cannot read: {error}"));
    println!("cargo::rerun-if-changed={file}");
    println!("cargo::rustc-cfg=embedded_engine");
    println!("cargo::rustc-env=RULEBOOK_ENGINE_FILE={file}");
    println!("cargo::rustc-env=RULEBOOK_ENGINE_HASH={}", &hex::encode(Sha256::digest(&bytes))[..16]);
}
