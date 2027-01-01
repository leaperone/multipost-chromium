# Windows x64

Vendored from [ungoogled-chromium-windows at da71820](https://github.com/ungoogled-software/ungoogled-chromium-windows/tree/da7182041a5101844ec2e9444bfead1dd3ebc70f).

The build uses the repository's root submodule and applies the shared MultiPost series after the Windows patches. CI copies the checkout to `C:\mpc` and runs from `platforms/windows`. Packaging uses the submodule version for the unsigned MultiPost ZIP and installer. The relay actions live in `.github/actions/windows-prepare` and `.github/actions/windows-stage`.
