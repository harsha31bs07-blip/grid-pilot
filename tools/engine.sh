#!/bin/sh
# Tests the engine and builds public/engine.wasm. Needs Rust with the target wasm32-unknown-unknown (we used 1.100.0).
set -e
cd "$(dirname "$0")/.."
cargo test --release --quiet --lib --manifest-path engine/Cargo.toml
RUSTFLAGS="-C strip=symbols --remap-path-prefix=$(cygpath -m "$PWD" 2>/dev/null || pwd)=." cargo build --release --quiet --lib --target wasm32-unknown-unknown --manifest-path engine/Cargo.toml
cp engine/target/wasm32-unknown-unknown/release/engine.wasm public/engine.wasm
wc -c public/engine.wasm
