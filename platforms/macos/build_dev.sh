#!/usr/bin/env bash
# Local incremental arm64 builds. Keep the release build and CI paths separate.
set -euo pipefail
mac=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$mac/../.." && pwd)
kernel="$root/ungoogled-chromium"
export MP_BUILD_DIR="${MP_BUILD_DIR:-$root/.artifacts/chromium-proto/build}"
jobs=${MP_JOBS:-6}
if [[ $(uname -m) != arm64 || $MP_BUILD_DIR != /* || ! $jobs =~ ^[1-9][0-9]*$ ]]; then
  echo 'Expected an arm64 Mac, absolute MP_BUILD_DIR and positive MP_JOBS.' >&2
  exit 2
fi
src="$MP_BUILD_DIR/src"
out=out/Default
export CARGO_BUILD_JOBS="$jobs"
mkdir -p "$MP_BUILD_DIR/download_cache"
if [[ ! -f "$MP_BUILD_DIR/substituted" ]]; then
  if [[ -f "$MP_BUILD_DIR/preparing" ]]; then
    echo "Incomplete source preparation in $MP_BUILD_DIR. Inspect it before resuming." >&2
    exit 1
  fi
  "$mac/retrieve_and_unpack_resource.sh" -d -g arm64
  touch "$MP_BUILD_DIR/preparing"
  python3 "$kernel/utils/prune_binaries.py" "$src" "$kernel/pruning.list"
  python3 "$kernel/utils/patches.py" apply "$src" "$kernel/patches" "$mac/patches" "$root/patches/multipost"
  python3 "$kernel/utils/domain_substitution.py" apply -r "$kernel/domain_regex.list" -f "$kernel/domain_substitution.list" "$src"
  touch "$MP_BUILD_DIR/substituted"
fi
if [[ ! -f "$MP_BUILD_DIR/resources" ]]; then
  "$mac/retrieve_and_unpack_resource.sh" -p arm64
  touch "$MP_BUILD_DIR/resources"
fi
if [[ ${1:-} == --prepare ]]; then exit 0; fi

cd "$src"
mkdir -p "$out"
if [[ ! -x "$out/gn" ]]; then
  ./tools/gn/bootstrap/bootstrap.py --build-path "$out" -o "$out/gn" --skip-generate-buildfiles -j "$jobs"
fi
if [[ ! -x third_party/rust-toolchain/bin/bindgen ]]; then
  ./tools/rust/build_bindgen.py --skip-test
fi
{
  cat "$kernel/flags.gn" "$mac/flags.macos.gn" | grep -Ev '^(is_official_build|symbol_level)='
  cat "$mac/flags.dev.gn"
  if [[ -n ${MP_SDK_PATH:-} ]]; then
    printf 'mac_sdk_path = "%s"\n' "$MP_SDK_PATH"
  fi
} > "$out/args.gn.next"
if ! cmp -s "$out/args.gn.next" "$out/args.gn" || [[ ! -f "$out/build.ninja" || ${1:-} == --gen ]]; then
  mv "$out/args.gn.next" "$out/args.gn"
  "$out/gn" gen "$out" --fail-on-unused-args
else
  rm "$out/args.gn.next"
fi
if [[ ${1:-} == --gen ]]; then exit 0; fi
if [[ $# == 0 ]]; then set -- chrome; fi
exec ninja -C "$out" -j "$jobs" "$@"
