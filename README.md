# multipost-chromium

Custom Chromium kernel build pipeline for **MultiPost Browser**, layering MultiPost Agent C++ patches on top of [`adryfish/fingerprint-chromium`](https://github.com/adryfish/fingerprint-chromium) (Ungoogled Chromium + C++ fingerprint spoofing) and [`ungoogled-chromium-portablelinux`](https://github.com/ungoogled-software/ungoogled-chromium-portablelinux).

## Current Milestone

- **Upstream Chromium**: `150.0.7871.186` (via `adryfish/fingerprint-chromium@150.0.7871.186` submodule)
- **Custom MultiPost Patches** (`patches/multipost/`):
  - `001-multipost-agent-switches.patch` — adds `--multipost-agent` and `--multipost-task-space` switches and propagates them from Browser process to Renderer processes (end-to-end verification patch for CI builds).
- **Target**: Linux `x86_64` AppImage & `.tar.xz` built on free public GitHub Actions runners via staged ninja relay (`prep` -> `build_part_01..10` -> `package`).
