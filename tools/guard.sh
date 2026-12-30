#!/bin/sh
# Proves the guard and builds public/guard.wasm. Needs Blood 0.0.28 and LLVM 16 or newer (we used 23.1.7).
# TOOLS: the folder that holds blood/bin and llvm/bin.
set -e
TOOLS="${TOOLS:-/c/dev/.tools}"
export PATH="$TOOLS/blood/bin:$TOOLS/llvm/bin:$PATH" BLOOD_CC="$TOOLS/llvm/bin/clang.exe" BLOOD_WASM_LD="$TOOLS/llvm/bin/wasm-ld.exe"
cd "$(dirname "$0")/../guard"
blood check
blood test --engine native
blood build guard --emit cdylib --target wasm32-unknown-unknown -o ../public/guard.wasm
