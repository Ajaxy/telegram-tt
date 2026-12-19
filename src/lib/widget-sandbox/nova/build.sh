#!/bin/sh
# Builds prebuilt/nova.wasm, the Nova engine the web worker runs widget code in
# (src/host/nova.ts), from TelegramMessenger/nova-safe at the revision that
# Cargo.toml and Cargo.lock pin (NOTICE.md).
#
#   nova/build.sh           rebuild prebuilt/nova.wasm, prebuilt.sha256 and
#                           LICENSES.txt (the crates' license texts)
#   nova/build.sh --check   rebuild in target-check/ and compare with
#                           prebuilt.sha256 (exit 1 on a difference)
#
# Needs rustup: rust-toolchain.toml pins the compiler and the target; and npx,
# for binaryen's wasm-opt at the version WASM_OPT pins. The output is
# committed, so the web build needs no Rust. The paths of this directory and
# of cargo's home are remapped out of the module (panic locations), so another
# checkout builds the same bytes on the same OS.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
CHECK=0
for arg in "$@"; do
  case $arg in
    --check) CHECK=1 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "build.sh: unknown argument $arg" >&2; exit 2 ;;
  esac
done
cd "$HERE"

native() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else echo "$1"; fi; }
hash_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

if [ "$CHECK" = 1 ]; then
  TARGET=$HERE/target-check
  trap 'rm -rf "$TARGET"' EXIT
else
  TARGET=$HERE/target
fi

# --import-memory: the worker makes the Memory and sizes it (WASM_INITIAL_PAGES in src/shared/protocol.ts).
# The encoded form splits only at the 0x1f separator, so a path with a space stays one flag (RUSTFLAGS splits at spaces).
US=$(printf '\037')
CARGO_ENCODED_RUSTFLAGS="-C${US}link-arg=--import-memory${US}--remap-path-prefix=$(native "${CARGO_HOME:-$HOME/.cargo}")=/cargo${US}--remap-path-prefix=$(native "$HERE")=/nova" \
  cargo build --release --locked --target wasm32-unknown-unknown --target-dir "$TARGET"
BUILT_RAW=$TARGET/wasm32-unknown-unknown/release/nova_web.wasm
OUT=$TARGET/nova.wasm

# wasm-opt -O3 over the opt-level "s" module: 5% faster scripts, 11% smaller, and V8 frames no larger (NOTICE.md).
# The features are those rustc enables for wasm32-unknown-unknown; the module keeps no target_features to read them from.
WASM_OPT=binaryen@132.0.0
npx --yes -p "$WASM_OPT" wasm-opt -O3 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
  --enable-mutable-globals --enable-multivalue --enable-reference-types "$(native "$BUILT_RAW")" -o "$(native "$OUT")"

if [ "$CHECK" = 1 ]; then
  BUILT=$(hash_of "$OUT")
  if [ "$BUILT  nova.wasm" != "$(cat prebuilt.sha256)" ]; then
    echo "build.sh: the build differs from prebuilt.sha256 ($BUILT)" >&2
    exit 1
  fi
  SHIPPED=$(hash_of prebuilt/nova.wasm)
  if [ "$SHIPPED" != "$BUILT" ]; then
    echo "build.sh: prebuilt/nova.wasm differs from the build and prebuilt.sha256 ($SHIPPED)" >&2
    exit 1
  fi
  echo "build.sh: prebuilt/nova.wasm matches the build"
else
  mkdir -p prebuilt
  cp "$OUT" prebuilt/nova.wasm
  echo "$(hash_of prebuilt/nova.wasm)  nova.wasm" > prebuilt.sha256
  node licenses.mjs
fi
