# Verification — 12 September 2026

## Mini focus timer — v0.1.3 (22 September 2026)

The compact timer is a separate, frameless, always-on-top window. It reads only the live focus state once per second and appears when the main window is minimized or hidden to the tray during a session. It keeps its position while hidden and reappears there for the next session.

An isolated Windows test used a separate application identifier and database. It verified the mini window appeared after minimizing, counted down from 03:00 to 02:59, opened the full Focus view, disappeared on restore, reappeared on a second minimize, and disappeared when the session ended. There were zero webview errors. The native drag command was allowed and the UI exposed a drag surface; synthetic browser mouse movement did not move the actual Windows pointer, so physical dragging still needs a manual check. Evidence: `test-results/mini-timer-verification.json` and `test-results/mini-timer.png`.

## Completed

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
