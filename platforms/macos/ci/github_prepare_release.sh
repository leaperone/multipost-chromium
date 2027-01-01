#!/bin/bash -eux

_root_dir="$(cd "$(dirname "$0")/.." && pwd)"

_main_repo="$_root_dir/../../ungoogled-chromium"
_chromium_version=$(cat "$_main_repo/chromium_version.txt")
_ungoogled_revision=$(cat "$_main_repo/revision.txt")

_x64_file_name="multipost-chromium-${_chromium_version}-${_ungoogled_revision}-x86_64-macos.dmg"
_arm64_file_name="multipost-chromium-${_chromium_version}-${_ungoogled_revision}-arm64-macos.dmg"
_release_tag_version="${_chromium_version}-${_ungoogled_revision}"
_release_name="${_release_tag_version}"

echo "x64_file_name=$_x64_file_name" >> $GITHUB_OUTPUT
echo "arm64_file_name=$_arm64_file_name" >> $GITHUB_OUTPUT
echo "release_tag_version=$_release_tag_version" >> $GITHUB_OUTPUT
echo "release_name=$_release_name" >> $GITHUB_OUTPUT
