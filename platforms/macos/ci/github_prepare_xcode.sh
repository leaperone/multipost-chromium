#!/usr/bin/env bash

set -euo pipefail

BASE_XCODE_PATH=/Applications/Xcode_26.0.app

if [ ! -e "$BASE_XCODE_PATH" ]; then
  echo "Failed to find a suitable version of Xcode"
  exit 1
fi

target_xcode="$(readlink -f "$BASE_XCODE_PATH")"
ls -l /Applications | grep Xcode

for xcode in /Applications/Xcode_*.app; do
  if [[ "$xcode" != "$target_xcode" && "$xcode" != "$BASE_XCODE_PATH" ]]; then
    sudo rm -rf "$xcode" || true
  fi
done

sudo xcode-select --switch "$target_xcode"
