#!/usr/bin/env bash

set -eu

_root_dir="$(dirname "$(greadlink -f "$0")")"
_main_repo="$_root_dir/../../ungoogled-chromium"
_chromium_version=$(cat "$_main_repo/chromium_version.txt")
_ungoogled_revision=$(cat "$_main_repo/revision.txt")
_target_cpu="$1"
_file_name="multipost-chromium-${_chromium_version}-${_ungoogled_revision}-${_target_cpu}-macos.dmg"

# Clear extended attributes before signing.
xattr -cs out/Default/Chromium.app
codesign --force --deep --sign - out/Default/Chromium.app
codesign --verify --deep --verbose=2 out/Default/Chromium.app

# Package the app
chrome/installer/mac/pkg-dmg \
  --sourcefile --source out/Default/Chromium.app \
  --target "$_root_dir/build/$_file_name" \
  --volname Chromium --symlink /Applications:/Applications \
  --format UDBZ --verbosity 2
