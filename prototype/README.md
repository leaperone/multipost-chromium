# Profile spaces on macOS

This opt-in arm64 prototype hosts up to eight regular Chromium profiles in one native window. Each profile owns its Browser, tab strip, toolbar, cookies and extensions. The first BrowserView owns the BrowserWidget. The others borrow it. Switching changes the visible client view and native command target. Chromium restores each session on the next launch.

## Build and run

Use an arm64 Mac with Xcode, Python 3, Node.js 24, Ninja and GNU readlink on PATH. Initialize the pinned submodule. Use an empty build directory on a volume with room for Chromium, the toolchain and object files.

```sh
git submodule update --init
export MP_BUILD_DIR="$PWD/.artifacts/chromium-proto/build"
export MP_JOBS=6
platforms/macos/build.sh --dev
node prototype/driver.mjs
```

Set `MP_SDK_PATH` to an installed macOS SDK directory to override the default. The pinned Chromium release targets SDK 26.5. The developer build uses the official lite source archive and the macOS download lists. It skips ChromeDriver, signing and packaging. It also uses ANGLE’s built-in shader sources at runtime, so the optional offline Metal toolchain is unnecessary for this mode. Without `--dev`, the existing release workflow still applies.

Use `--dev --prepare` to stop after source and toolchain setup, `--dev --gen` to generate Ninja files, or `--dev <object target>` to compile an individual object. Source preparation runs once per build directory. When changing a patch, update the prepared source tree as well. To replay the full series from scratch, select a new empty build directory. Repeating `--dev` retains the output in `src/out/Default`.

The driver uses a dedicated directory under `$MP_BUILD_DIR/prototype` and the mock keychain. Edit `sidebar.html` and restart the driver to change the sidebar without rebuilding Chromium. The page runs in a nonpersistent WKWebView. Its message handler checks the view, main frame, local file and action. It can switch spaces and operate on tabs in the selected space.

## Private API v1

Start the browser with an absolute dedicated `--user-data-dir`, `--no-startup-window`, `--multipost-spaces` and `--remote-debugging-pipe`. Pass `--multipost-spaces=<absolute HTML file>` to reserve the sidebar. Omitting the file leaves the full window to Chromium. A debugging port disables the handler.

Send NUL-terminated UTF-8 JSON on inherited descriptor 3 and read replies and events on descriptor 4. Requests use an integer `id`, a `method` below and an optional object `params`. Only root messages without `sessionId` enter this handler. The browser exposes no public extension API for these operations.

| Method | Parameters | Result |
| --- | --- | --- |
| `MultiPost.getVersion` | None | Integer `apiVersion` and `maxProfiles` |
| `MultiPost.subscribe` | Boolean `enabled` | Current snapshot. Events start disabled. |
| `MultiPost.listProfiles`, `MultiPost.getCurrentProfile` | None | Snapshot of the profiles loaded in this process |
| `MultiPost.ensureProfile` | `profile` | Snapshot. Creates or reopens a persistent profile once. The first one becomes active. |
| `MultiPost.switchProfile` | `profile` | Snapshot with the selected profile |
| `MultiPost.openTab` | `profile`, optional HTTP(S) `url` or `about:blank` | Snapshot plus `targetId`. Defaults to a blank tab. Does not switch profiles. |
| `MultiPost.activateTab`, `MultiPost.closeTab` | `profile` and its `targetId` | Snapshot. Closing the last tab through this API leaves a blank tab. |
| `MultiPost.postSidebarMessage` | JSON object `message` | Empty object once queued. Requires the optional sidebar. |

The application supplies case-sensitive opaque IDs matching `[A-Za-z0-9_-]{1,48}`. Chromium hex-encodes their bytes for directory names. Reuse the same IDs after a restart. Names, colors and ordering belong to the application. A snapshot contains `profiles: [{id, browserContextId, tabs: [{targetId, title, url, active}]}]`, plus `current` and the numeric macOS `windowNumber` when a window exists. Query fresh context and target IDs on each launch.

While subscribed, the browser emits `MultiPost.stateChanged` with the latest snapshot in `params`. Profile loads, switches, tab insertion, removal, movement, selection, title and URL updates can be coalesced. Replace application state with the snapshot. Do not count events as individual operations. Unsubscribe with `enabled: false`.

The local WKWebView sends objects via `window.webkit.messageHandlers.spaces.postMessage(object)`. The pipe receives `MultiPost.sidebarMessage` with `params.message` while subscribed. In the other direction, `MultiPost.postSidebarMessage` delivers a standard window `message` event with the object in `event.data`. Messages are limited to 64 KiB of serialized JSON in each direction. Only the configured local main frame is trusted. The sample driver validates actions, selects the profile and target, and sends only presentation data back. Never turn arbitrary sidebar input into CDP calls.

Match replies by `id`. Success carries `result`. Rejected commands carry `error.code = -32000` and a diagnostic `error.message`. Invalid IDs or URLs, unknown targets, a full profile table, a busy window and an unavailable sidebar are errors. Await each load before sending more profile commands. Re-read state after an asynchronous close. Check `apiVersion` before subscribing. Additive fields or commands can appear within a version. Incompatible changes require a new integer version. Clients must reject unsupported versions and ignore unknown fields.

## Verification

```sh
node --test prototype/driver.test.mjs
node prototype/verify.mjs
```

The second command needs a graphical session and permission to capture the prototype window. It starts a loopback site with persistent login cookies and creates an isolated data directory for each run. Test-only operations require the additional `--multipost-test` flag. They install two unpacked extension fixtures, exercise native input and inspect window routing. The test checks API versioning, subscription and event delivery, extension and site isolation, CDP bindings, tab state, sidebar clicks, menu and keyboard routing, a normal restart and closing the window while Work is selected. A separate launch checks that omitting the sidebar reserves no space. It writes `verification.json`, `personal.png` and `work.png` under `MP_EVIDENCE` or `$MP_BUILD_DIR/evidence`. Both captures show the same window after session restoration. The script checks the sidebar crop for a blank render. Inspect the two images alongside the assertions.

When the app is active, the test requires a key window. In an inactive graphical session, the test sends native events to the sidebar hit view and uses Chromium’s window key-equivalent dispatcher and native menu with the host window as the target. The report records the actual application and key-window state. This mode does not test OS-wide foreground activation. Test data remains under the build directory for inspection.

The sample driver opens three application-defined profiles in one normal window. The API supports up to eight per process. Pop-ups, tab detachment, full-screen transitions and crash recovery are outside the test scenarios. Use isolated test data only.
