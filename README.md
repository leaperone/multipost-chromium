# multipost-chromium

Custom Chromium kernel build pipeline for **MultiPost Browser**, layering MultiPost Agent C++ patches on top of [`adryfish/fingerprint-chromium`](https://github.com/adryfish/fingerprint-chromium) (Ungoogled Chromium + C++ fingerprint spoofing) and [`ungoogled-chromium-portablelinux`](https://github.com/ungoogled-software/ungoogled-chromium-portablelinux).

## Current Milestone

- **Upstream Chromium**: `150.0.7871.186` (via `adryfish/fingerprint-chromium@150.0.7871.186` submodule)
- **Custom MultiPost Patches** (`patches/multipost/`):
  - `001-multipost-agent-switches.patch` — adds `--multipost-agent` and `--multipost-task-space` switches and propagates them from Browser process to Renderer processes (end-to-end verification patch for CI builds).
  - `002-restore-runtime-bindings.patch` restores upstream V8 Runtime events and global bindings on all three platforms.
  - `003-macos-profile-spaces.patch` adds the opt-in [single-window profile prototype](prototype/README.md) through the macOS series.
  - `004-macos-runtime-metal-shaders.patch` makes offline shader compilation optional for local macOS development.
- **Target**: Linux `x86_64` AppImage & `.tar.xz` built on free public GitHub Actions runners via staged ninja relay (`prep` -> `build_part_01..10` -> `package`).

## Windows / macOS

The Windows and macOS workflows run on free GitHub-hosted runners. Start either workflow manually to download its Actions artifacts. On a matching tag, each workflow also uploads its packages to the same GitHub release as Linux.

Each build applies the root `ungoogled-chromium/patches` series, then `platforms/<os>/patches`, then the shared `patches/multipost/series`. The platform directories also contain the build scripts, download lists and GN flags. The version `<ver>` combines `chromium_version.txt` and `revision.txt` from the root submodule, for example `150.0.7871.186-1`.

| Platform | Build runners and stages | Actions artifact | Files |
| --- | --- | --- | --- |
| Windows x64 | 16 stages on `windows-2022`, up to 3.5 hours of Ninja per stage | `multipost-chromium-windows-x64` | `multipost-chromium-<ver>-windows_x64.zip` and `multipost-chromium-<ver>-windows_x64_installer.exe` |
| macOS arm64 and x86_64 | Up to 20 stages per architecture on `macos-15-intel`, with a five-hour build budget per stage | `multipost-chromium-macos-<arch>` | `multipost-chromium-<ver>-<arch>-macos.dmg` and its `.dmg.hashes.md` file |

Windows packages are unsigned. The Intel macOS runner cross-compiles the arm64 build. Both macOS builds use ad-hoc signatures and are verified before packaging. They are not notarized, so Gatekeeper may warn when opening the app.
