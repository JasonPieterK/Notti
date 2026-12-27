#!/bin/sh
# Builds the search core and the Android test app. Needs Rust, Java 17 or newer, and ANDROID_HOME.
set -e
cd "$(dirname "$0")"
(cd core && cargo test -q && cargo build -q --release --target wasm32-unknown-unknown)
cp core/target/wasm32-unknown-unknown/release/notti_core.wasm web/core.wasm
(cd android && ./gradlew -q assembleRelease)
ls -l android/app/build/outputs/apk/release/app-release.apk
