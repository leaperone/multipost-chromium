#!/bin/bash -eux

_root_dir="$(cd "$(dirname "$0")/.." && pwd)"

_main_repo="$_root_dir/../../ungoogled-chromium"
_chromium_version=$(cat "$_main_repo/chromium_version.txt")
_ungoogled_revision=$(cat "$_main_repo/revision.txt")

_x64_hash_name="multipost-chromium-${_chromium_version}-${_ungoogled_revision}-x86_64-macos.dmg.hashes.md"
_arm64_hash_name="multipost-chromium-${_chromium_version}-${_ungoogled_revision}-arm64-macos.dmg.hashes.md"
_release_tag_version="${_chromium_version}-${_ungoogled_revision}"

_gh_run_href="https://github.com/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}"

touch ./github_release_note.md
printf '## MultiPost Chromium macOS %s\n\n' "$_release_tag_version" | tee -a ./github_release_note.md

cat $_arm64_hash_name | tee -a ./github_release_note.md
printf '\n' | tee -a ./github_release_note.md
cat $_x64_hash_name | tee -a ./github_release_note.md
printf '\n\n---\n\n' | tee -a ./github_release_note.md
printf 'See [this GitHub Actions Run](%s) for the [Workflow file](%s/workflow) used as well as the build logs and artifacts\n' "$_gh_run_href" "$_gh_run_href" | tee -a ./github_release_note.md
