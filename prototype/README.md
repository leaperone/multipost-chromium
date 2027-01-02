# Profile spaces on macOS

This opt-in arm64 prototype keeps two regular Chromium profiles in one native window. Each profile owns its Browser, tab strip, toolbar, cookies and extensions. The second BrowserView borrows the first BrowserWidget. Switching changes the visible client view and native command target. Chromium restores each session on the next launch.

## Build and run

Use an arm64 Mac with Xcode, Python 3, Node.js 24, Ninja and GNU readlink on PATH. Initialize the pinned submodule. Use an empty build directory on a volume with room for Chromium, the toolchain and object files.

```sh
git submodule update --init
export MP_BUILD_DIR="$PWD/.artifacts/chromium-proto/build"
export MP_JOBS=6
platforms/macos/build.sh --dev
node prototype/driver.mjs
```

Set `MP_SDK_PATH` to an installed macOS SDK directory to override the default. The pinned Chromium release targets SDK 26.5. The developer build uses the official lite source archive and the macOS download lists. It skips ChromeDriver, signing and packaging. Without `--dev`, the existing release workflow still applies.

Use `--dev --prepare` to stop after source and toolchain setup, `--dev --gen` to generate Ninja files, or `--dev <object target>` to compile an individual object. Source preparation runs once per build directory. When changing a patch, update the prepared source tree as well. To replay the full series from scratch, select a new empty build directory. Repeating `--dev` retains the output in `src/out/Default`.

The driver uses a dedicated directory under `$MP_BUILD_DIR/prototype` and the mock keychain. Edit `sidebar.html` and restart the driver to change the sidebar without rebuilding Chromium. The page runs in a nonpersistent WKWebView. Its message handler checks the view, main frame, local file and action. It can switch spaces and operate on tabs in the selected space.

## Private commands

The driver passes `--multipost-spaces=<absolute sidebar file>`, `--user-data-dir`, `--no-startup-window` and `--remote-debugging-pipe`. Use NUL-delimited JSON on inherited file descriptors 3 and 4. These commands are handled only on the root JSON pipe. Supplying a debugging port disables the custom handler. The browser does not register a public extension API.

| Method | Parameters |
| --- | --- |
| `MultiPost.listProfiles`, `MultiPost.getCurrentProfile` | None |
| `MultiPost.ensureProfile`, `MultiPost.switchProfile` | `profile` is `personal` or `work` |
| `MultiPost.openTab` | `profile` and an optional HTTP(S) URL in `url`. Defaults to a blank tab. |
| `MultiPost.activateTab`, `MultiPost.closeTab` | `profile` and a `targetId` owned by that profile |

Successful replies include the loaded profiles, their `browserContextId` values and tab lists. Once a window exists, `current` and `windowNumber` identify the selected space and native window. Opening a tab also returns its `targetId`. Keep the profile name across restarts and query fresh CDP identifiers. Await each profile load before issuing more commands.

## Verification

```sh
node --test prototype/driver.test.mjs
node prototype/verify.mjs
```

The second command needs a graphical session and permission to capture the prototype window. It starts a loopback site with persistent login cookies and creates an isolated data directory for each run. Test-only operations require the additional `--multipost-test` flag. They install two unpacked extension fixtures, exercise native input and inspect window routing. The test checks extension and website isolation, CDP bindings, tab state, sidebar input, menu and keyboard routing, a normal restart and closing the shared window while Work is selected. It writes `verification.json`, `personal.png` and `work.png` under `MP_EVIDENCE` or `$MP_BUILD_DIR/evidence`. Inspect the images alongside the assertions. Test data remains under the build directory for inspection.

The prototype covers one normal window and two fixed profiles. Pop-ups, tab detachment, full-screen transitions and crash recovery are outside the test scenarios. Use isolated test data only.
