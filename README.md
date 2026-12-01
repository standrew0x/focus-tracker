# Focus Tracker

A Windows-first, local-only activity and focus tracker. Built with Rust, SQLite, Tauri 2, React and TypeScript. No accounts, telemetry, network services, screenshots, input hooks, or clipboard access.

## Local build 0.2.0

The redesigned local update is `release/focus-tracker_0.2.0_x64.exe`, with an installer at `release/Focus Tracker_0.2.0_x64-setup.exe`. Today puts the next session first; Focus has a live setup preview and progress dial; Settings is grouped into General, Tracking & privacy, and Data. The Orbit branding and close/reopen fix are preserved. Quit the currently running copy from its tray menu before opening the update. This build has not been committed, published, or installed over the existing app.

See `UI_DESIGN.md` for the design decisions and `VERIFICATION.md` for test evidence.

## Download and install

Download the Windows x64 installer from the [latest GitHub release](https://github.com/standrew0x/focus-tracker/releases/latest). Under **Assets**, select `Focus.Tracker_0.1.3_x64-setup.exe`; the source-code ZIP files are for developers.

1. Run the downloaded installer and follow the setup prompts.
2. Open **Focus Tracker** from the Windows Start menu.
3. Complete onboarding, choose your privacy settings, and consent to activity tracking.
4. Use the dashboard to review activity or start a session in the Focus view.

No Node.js, Rust, or Git installation is required. This release is for x64 Windows PCs; macOS, Linux, and native ARM64 builds are not provided. The installer is not code-signed, so Windows may display an unknown-publisher or SmartScreen warning. Download only from this repository's release page and proceed only if you trust the app. Each release includes `SHA256SUMS.txt` to verify the installer.

Tracking data stays on your PC. Closing the main window keeps the app running in the system tray; choose **Quit** from the tray menu to exit. Tracking can be paused in the app, and Windows startup is off by default.

## Architecture

- `src-tauri/src/platform.rs`: Windows foreground process, optional title, last-input timestamp, desktop availability, and full-screen grayscale control. Replaceable OS adapter.
- `src-tauri/src/tracker.rs`: deterministic interval engine. One-second sampling, bounded intervals, idle transitions, gap rejection and 30-second checkpoints.
- `src-tauri/src/store.rs` and `migrations/`: SQLite WAL storage, migrations, settings, focus records and transactions.
- `src-tauri/src/service.rs`: tracking lifecycle, focus rules, durable checkpoints, commands and exports.
- `src-tauri/src/main.rs`: Tauri window, tray and background worker. Closing the window keeps tracking alive; Quit ends it.
- `src/analytics.ts`: pure range clipping, local calendar buckets, totals and focus score presentation.
- `src/App.tsx`: Today, Focus, and Review workspace, with app classification and settings inside Preferences.

## Workspace

- **Today:** daily focus target, activity totals, app usage, timeline preview, and recent session outcomes.
- **Focus:** set an intention, choose a duration, and run a session with optional grayscale and app rules.
- **Review:** session outcomes, time and app breakdowns, and the full timeline share one date range.
- **Preferences:** expand this sidebar section to classify applications or open settings, exports, and privacy controls.

After a session, record whether the goal was reached, partly reached, or not reached. Reflections and notes appear before optional time and app details. The app-based focus score is available in those details; it does not measure the quality of the work.

## Roadmap

1. **Reliable tracking first:** native process detection, configurable idle threshold, lock/gap exclusion, SQLite migrations, checkpoint recovery, deterministic tests and live probe.
2. **Dashboard:** real totals, app percentages, searchable apps, chronological timeline.
3. **Focus:** named sessions, goals, custom durations, pause/resume, app rules, gentle reminders, summary and reflection.
4. **Basic analytics:** date ranges, daily charts, categories, app detail, daily target. Longer observation validates accuracy before expanding insight generation.
5. **Later:** richer weekly reviews, streaks, context-switch patterns, app icons, retention rules and accessibility review.
6. **Optional later:** explicit-consent browser extension, blocking, macOS and opt-in sync.

## Time contract

Times are stored as UTC epoch milliseconds; the UI clips intervals into the selected local calendar range (including DST). Display uses the computer's current timezone. App switches are sampled to approximately one second. The last observed foreground app owns the interval until the next sample. No interval is kept open in the database. A forced exit can lose up to 30 seconds, but cannot create hours of invented activity. Normal quit flushes the buffer.

The idle threshold is a grace period: time before the threshold counts as active; time after it is idle. Lock/unavailable desktop and sampling gaps longer than five seconds are excluded. Focus elapsed time counts only observed, unpaused intervals; sleep and lock suspend the countdown. Unknown processes are labeled explicitly, never guessed from titles. Backward clock movement discards time until timestamps catch up, preventing overlapping records.

Focus time means active time in productive or explicitly allowed apps **during a focus session**. Explicit distraction rules win over allowed rules. Score = focused time / observed session time × 100, less an optional capped switch penalty. Neutral time and idle remain visible. Historical focus classification is frozen when recorded; ordinary app categories use current user preferences.

Focus sessions can optionally make the Windows desktop black and white. The app saves the existing Windows color effect before applying grayscale, restores it on pause, end, completion, or app exit, and lets the user switch color on or off during a live session. The default for new sessions is configurable in Settings.

Minimizing the main window during a focus session shows a compact timer above other windows. Drag the timer to move it; use its arrow button to return to the full Focus view. The timer also appears when the main window is closed to the tray, and disappears when the session ends or the main window is restored.

## Development

```powershell
npm install
npm run test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri dev -- --features desktop
npm run tauri build -- --features desktop
```

Native debug probe (explicitly starts temporary tracking; no database):

```powershell
cargo run --manifest-path src-tauri/Cargo.toml --bin tracker-probe -- --seconds 30
```

The first desktop launch waits for onboarding consent. Basic privacy stores no window titles. Startup defaults off. Data lives in the OS app-local-data directory shown in Settings. Exports are made locally through the native save dialog. Browser-only development shows an empty disconnected preview and never fabricates usage.

## Technical references

- [Microsoft foreground window API](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getforegroundwindow)
- [Microsoft last-input API](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getlastinputinfo)
- [Microsoft input desktop API](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-openinputdesktop)
- [Tauri system tray](https://v2.tauri.app/learn/system-tray/)

Website attribution is deliberately deferred. Window titles are optional context, not reliable URLs. A future extension should send only the active tab's hostname, correlate it with the foreground browser, avoid incognito data, authenticate its local channel, and collect only after explicit opt-in.
