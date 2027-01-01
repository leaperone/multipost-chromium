# macOS

Vendored from [ungoogled-chromium-macos at 9cbd94c](https://github.com/ungoogled-software/ungoogled-chromium-macos/tree/9cbd94c2b8f6f2a58a80bf32b3e01b68f3d129d4).

The scripts use the repository's root submodule and apply the shared MultiPost series after the macOS patches. The upstream GitHub scripts moved to `ci/` and run from `platforms/macos`. The Intel runner builds x86_64 and cross-compiles arm64. Local and CI builds share the ad-hoc signing and DMG script. CI also generates hashes for each image.
