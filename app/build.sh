#!/bin/sh
# Builds the search core and the Android test app. Needs Rust (with rust-src), Node, Java 17 or newer, and ANDROID_HOME.
# The core is built for the first version of WebAssembly, so old WebViews can run it.
set -e
cd "$(dirname "$0")"
(cd core && cargo test -q && RUSTC_BOOTSTRAP=1 RUSTFLAGS='-C target-cpu=mvp' cargo build -q --release --target wasm32-unknown-unknown -Zbuild-std=std,panic_abort)
cp core/target/wasm32-unknown-unknown/release/notti_core.wasm web/core.wasm
npm install --silent
(cd android && ./gradlew -q assembleRelease)
ls -l android/app/build/outputs/apk/release/app-release.apk
