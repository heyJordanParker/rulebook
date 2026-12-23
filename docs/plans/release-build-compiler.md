# The release build uses rustup's compiler

## Problem

The agent that releases rulebook tries the release build on Jordan's Mac first, before each release. That build fails there, with "can't find crate for `core`" at the Intel Mac program. It failed three times while 0.18.4 was released, and passes only when the agent sets `RUSTC` by hand. The need lasts as long as rulebook releases. No release failed on GitHub's Mac.

`cargo xtask dist` starts cargo through `rustup run stable`, because rustup's Rust has all four targets. cargo then starts `rustc` by its name. That Mac's `PATH` names Homebrew's folder before rustup's, so cargo gets Homebrew's compiler, which has no Intel Mac target.

Source: the 0.18.4 release, in #th_la5tfbw4nrm2.

## rulebook

### Capabilities

none change.

### Precedent

ESLint, as `Precedent.md` says, does not cover a Rust build. The build follows cargo's own way to choose a compiler, the `RUSTC` variable, which its reference documents under "Environment variables Cargo reads".

### API changes

none.

### Depends on

- rustup, as today

## Overlaps

none.

## UX changes

none.

## Architecture

1. It uses cargo's documented variable, and adds nothing of its own.
2. ESLint still holds for the Module.
3. The work needs one fact, the path of rustup's stable compiler, and rustup prints it.
4. Today's Architecture supports that. `rustup_cargo` in `cli/xtask/src/main.rs` is the one place that starts cargo.

`rustup_cargo` will ask `rustup which --toolchain stable rustc`, in place of `rustup --version`. When rustup answers, the function starts `rustup run stable cargo` with `RUSTC` set to that path. When it does not, the function starts the plain `cargo`, as today.

## Verification

- With Homebrew's folder first on `PATH` and `RUSTC` unset, `CMOD_MACHINES=darwin-x64 cargo xtask dist` in `cli/` builds the Intel Mac program. Today it fails.
- The same command with no `CMOD_MACHINES` builds all four programs.

## Done when

- On Jordan's Mac, `cargo xtask dist` builds all four programs with no variable set by hand.

## Revisions

1. The first design.
