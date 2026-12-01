# Verification

## UI and UX redesign � v0.2.0 (5 November 2026)

Production TypeScript/Vite and Windows release builds passed. The portable app and NSIS installer are in `release/` with version 0.2.0 metadata and verified source/copy SHA-256 matches in `SHA256-0.2.0.txt`. Existing releases were preserved. Installer generation used the host's cached NSIS tools after the restricted build environment could not resolve its download host. A second bundling pass reported the already-patched bundle-type marker warning; the installer completed successfully and no updater plugin is configured.

- Seven analytics tests passed. No tracking, storage, grayscale or native lifecycle implementation was changed in this redesign.
- `scripts/qa-ui.mjs` passed the browser empty-state/navigation/keyboard/runtime checks.
- `scripts/qa-redesign.mjs` passed populated browser UI checks using synthetic data inside the test browser only. Tested start/pause/resume, session reuse, duration validation, end confirmation, reflections, all Review views, settings groups, appearance preview/save, unmatched app search, Ctrl+K/Escape, reduced motion, and widths 1280, 960 and 390 without page overflow. Screenshots were visually inspected in dark/light mode and at desktop minimum width. Evidence: `test-results/redesign/browser-verification.json` and screenshots there.
- An isolated packaged `desktop,test-instance` build passed native tracking/privacy/pause checks and a complete one-minute session: elapsed and linked activity both exactly 60,000 ms, zero titles stored, reflection saved/reopened, outcome counts and date filtering correct, zero webview errors. Evidence copied to `test-results/redesign/native-session.json`.
- Native interaction checks passed cancel-end, end-and-review, X hiding the window, mini timer appearing, restore hiding the mini timer, and saved reflection. Evidence: `test-results/redesign/native-interactions.json`. The native test build preceded the last compact-height CSS and Escape-confirmation polish; those final changes passed browser checks and are included in the production package.
- The isolated test profile was paused and its process closed. A read-only SQLite check returned `ok`. The normal installed app remained running; its database and startup entry were not modified.

Limits: the installer was built but not installed over the user's app. Grayscale's Windows display effect and physical dragging were not retested in this UI pass. Long-running reliability remains on hold. No Git mutations or publication were performed.


## Orbit branding and close/reopen fix — v0.1.4 (16 October 2026)

The previous build reproduced the reported failure: the native window hid on close, reopening its executable restored it with raw Win32 calls, and a subsequent native close left it visible. Those raw calls bypassed Tao's cached visibility flag. Duplicate launches now signal a per-instance Windows event; the resident app restores its window through Tauri on its existing worker, outside the tracking lock.

An isolated packaged build passed three native WM_CLOSE/system-close and Windows shell relaunch cycles. The same test passed closing during a focus session, relaunching to the main window, hiding the mini timer on restore, closing again to show the mini timer, and restoring through the app's focus action. The final test session ended and tracking was paused. No JavaScript runtime errors were recorded. Evidence: `test-results/window-close/verification.json` and `orbit-brand.png`. The native probe and reproducible regression are `scripts/native-window.py` and `scripts/verify-window-lifecycle.mjs`.

The selected Orbit image is retained at `src/assets/brand-orbit.png`; Windows icons were generated from it, and the tray uses the application's embedded icon. TypeScript/Vite and Windows release builds passed, as did all 15 Rust and 7 analytics tests. The optional live grayscale display test remained skipped. The Windows x64 portable app and NSIS installer were built and copied into `release/`, with matching source/copy SHA-256 hashes in `release/SHA256-0.1.4.txt`. The running user's app and its database were not replaced during isolated testing.

## Simplified workspace and goal outcomes (15 October 2026)

The main navigation is Today, Focus, and Review. Review combines Sessions, Time & apps, and Timeline with a shared date range. App classification and Settings are inside the expandable Preferences section. Session completion leads with the intention, goal outcome, and reflection; the app-based focus score is inside optional Time & app details.

Browser and isolated Windows desktop checks passed for navigation, all Review views, nested preferences, Ctrl+K/Escape, and runtime errors. A one-minute native session verified timer pause/resume, exact 60,000 ms completion and allocation, saving an outcome and note, reopening the saved reflection, Review outcome totals, and Today/Yesterday filtering. Review layouts fit the minimum 960 × 680 desktop viewport. The analytics tests (7) and production frontend and Windows builds passed. Light-theme selected controls resolve to dark text on a light surface. The test used separate SQLite and WebView profiles, and its temporary startup entry was removed with the normal startup entry unchanged.

Evidence: `test-results/navigation-outcomes/native-verification.json` and screenshots in the same folder. Updated local executable: `release/focus-tracker-simplified.exe`. This local build has not been published or installed over the user's existing app.

## Mini focus timer — v0.1.3 (22 September 2026)

The compact timer is a separate, frameless, always-on-top window. It reads only the live focus state once per second and appears when the main window is minimized or hidden to the tray during a session. It keeps its position while hidden and reappears there for the next session.

An isolated Windows test used a separate application identifier and database. It verified the mini window appeared after minimizing, counted down from 03:00 to 02:59, opened the full Focus view, disappeared on restore, reappeared on a second minimize, and disappeared when the session ended. There were zero webview errors. The native drag command was allowed and the UI exposed a drag surface; synthetic browser mouse movement did not move the actual Windows pointer, so physical dragging still needs a manual check. Evidence: `test-results/mini-timer-verification.json` and `test-results/mini-timer.png`.

## Original MVP checks (12 September 2026)

- Rust core: **15 passing automated tests**. Foreground attribution, idle cutoff and resumption, lock/sleep gaps, backward clock changes, UTC midnight, pause reset, migrations, transaction rollback, focus rules, privacy pause, exact completion boundary, crash recovery, checkpoint collapsing, and compatibility with focus records saved before grayscale existed.
- TypeScript analytics: **7 passing tests**. Range clipping, local-midnight splitting, checkpoint merging, app-switch counts, session-only focus attribution, score boundaries, and calendar bucket conservation.
- Production TypeScript/Vite build passed. Optimized Windows x64 Tauri executable and NSIS installer built.
- Six-page browser preview: navigation, horizontal layout, Ctrl+K/Escape palette and JavaScript runtime checks passed. No demonstration activity was injected.
- Native Windows UI: onboarding, real foreground activity reaching the service, Basic mode without titles, Pause Tracking without additional records, resume, all six pages, and keyboard palette passed.
- A real one-minute native focus session was started, paused, resumed and completed. **Elapsed: 60,000 ms. Sum of linked activity: 60,000 ms. Saved titles: 0. JavaScript errors: 0.** Goal reflection was saved, and tracking was paused at the end.
- Test data was isolated under `test-results/native-data`; first normal launch retains fresh onboarding. Windows startup was left off.
- After the test app exited, a separate read-only SQLite connection verified database integrity, the saved reflection, exactly 60,000 ms of session activity, zero overlapping intervals, zero saved titles, and tracking paused. Release SHA-256 hashes were verified against the copied installer and executable.

## Hang regression — v0.1.1

Windows Event Viewer confirmed an `AppHangB1` for v0.1.0. The tracker worker updated the tray while holding the same mutex that synchronous frontend commands could wait for on the native UI thread. That lock inversion could deadlock the application.

The worker now releases tracker state before calling any tray or window API. All SQLite-backed commands run away from the native UI thread. Frontend refreshes cannot overlap, adjacent durability checkpoints are collapsed before IPC, and the ordinary dashboard loads seven days rather than 30.

Regression validation used an isolated database containing 100,000 activity rows. The native app completed 120 concurrent snapshot requests and 24 pause/resume state changes in 16,085 ms while the WebView rendered 2,318 animation frames. The last observed frame was 1 ms old and there were zero JavaScript errors. The same live database payload currently used by v0.1.0 shrinks from 695 stored checkpoint rows to 233 UI intervals, a 66.5% reduction.

## Black-and-white focus mode — v0.1.2

The focus setup includes an optional black-and-white screen control, the live timer can switch between grayscale and color, and Settings stores the preferred default for new sessions. The native controller captures the current Windows full-screen color matrix before applying grayscale and restores that exact matrix on pause, end, natural completion, or app exit.

An opt-in live Windows test applied grayscale through the same native controller and restored the previous color effect successfully. Rust tests passed with 15 automated tests plus this live display round-trip; all 7 TypeScript analytics tests and the production TypeScript/Vite build passed. The x64 executable and NSIS installer both report version 0.1.2 in Windows file metadata.

The local native test record is `test-results/native-verification.json`; screenshots are in `test-results/`. These are ignored development artifacts, not part of the installer. Computer-use reported an Escape stop; no further computer-use input was issued afterward.

## Limits of this verification

Physical sleep/wake, lock/unlock, restart and all-day battery/performance behavior still need a real-world soak test. Their interval accounting is covered by deterministic tests, but this is not equivalent to testing every Windows power state. The tray implementation compiled; hide/reopen/quit was not manually exercised after computer-use stopped. Automatic Windows startup was implemented but deliberately not enabled on the development computer.

Window titles are optional context, not website attribution. Browser extensions, blocking, cloud sync, sophisticated weekly reviews and long-term streak insights remain later milestones.

## Repeat

```powershell
npm ci
npm run test
cargo test --offline --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --features desktop
```

For local UI tests, run `npm run dev` then `node scripts/qa-ui.mjs`. The native test accepts `--desktop`, connects to a test-only WebView2 debugging port at 9223 and requires a fresh isolated database. Never enable that debugging port for ordinary use. Launch the executable with `--data-dir <absolute-test-directory>` for an isolated test profile; omit the argument for normal use.

The app performs no background uploads. SQLite files are local, unencrypted, and protected by the Windows user profile's filesystem permissions. Export JSON for a complete portable copy, or quit the app before copying the database.
