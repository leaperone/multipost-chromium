#!/bin/bash -eux
# Simple script for packing Ungoogled-Chromium macOS build artifacts on GitHub Actions

_target_cpu="${1:-x86_64}"

_root_dir="$(cd "$(dirname "$0")/.." && pwd)"
_src_dir="$_root_dir/build/src"

# If build finished successfully
if [[ -f "$_root_dir/build_finished_$_target_cpu.log" ]] ; then
  _main_repo="$_root_dir/../../ungoogled-chromium"
  _chromium_version=$(cat "$_main_repo/chromium_version.txt")
  _ungoogled_revision=$(cat "$_main_repo/revision.txt")
  _file_name="multipost-chromium-${_chromium_version}-${_ungoogled_revision}-${_target_cpu}-macos.dmg"
  _hash_name="${_file_name}.hashes.md"

  cd "$_src_dir"
  "$_root_dir/sign_and_package_app.sh" "$_target_cpu"

  cd "$_root_dir/build"
  set -o pipefail
  echo -e "md5: \nsha1: \nsha256: " | tee ./hash_types.txt
  { md5sum "$_file_name" ; sha1sum "$_file_name" ; sha256sum "$_file_name" ; } | tee ./sums.txt

  _hash_md=$(paste ./hash_types.txt ./sums.txt | awk '{print $1 " " $2}')

  printf '[Hashes](https://en.wikipedia.org/wiki/Cryptographic_hash_function) for the disk image `%s`: \n' "$_file_name" | tee -a "./${_hash_name}"
  printf '\n```\n%s\n```\n' "$_hash_md" | tee -a "./${_hash_name}"

  cd "$_root_dir"
  mkdir -p release_asset
  mv "build/$_file_name" "build/$_hash_name" release_asset/
else
  gsync --file-system "$_src_dir"
  set -o pipefail
  tar -C build -c -f - src | zstd -vv -11 -T0 -o build_src.tar.zst
  sha256sum ./build_src.tar.zst | tee ./sums.txt

  mkdir -p upload_part_build
  mv build_src.tar.zst sums.txt upload_part_build/
  cp -va ./*.log upload_part_build/
fi

mkdir upload_logs
mv -vn ./*.log upload_logs/

ls -kahl upload_logs/
du -hs upload_logs/

echo "ready for upload action"
