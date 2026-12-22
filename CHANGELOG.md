# Changelog

## 0.3.0

- First-run setup explains local activity tracking, sets a daily focus target and lets you choose when tracking begins.
- Choose Start tracking or Explore first. Both save your setup. You can resume tracking from the bottom bar.
- Choose a target preset or enter a custom number of minutes. Windows startup is optional.

## 0.2.0 — 2026-11-05

- Reworked Today around starting or returning to a session, with compact daily progress and activity totals.
- Refined the sage and charcoal theme, Windows-native typography, navigation hierarchy, light mode and narrow layouts.
- Added a session setup preview, reuse of the last session, clearer duration validation, and a quiet progress dial during focus.
- Added confirmation before ending a session and grouped Settings into General, Tracking & privacy, and Data, with appearance preview and save feedback.
- Kept tracking controls visible at the bottom and added a useful no-match state for application search.
- Preserved the Orbit icon, local-only data handling, native close/reopen fix and compact timer.

## 0.1.4 — 2026-10-16

- Replaced the target-ring branding with the selected sage-green Orbit icon across the app, Windows icon, and system tray.
- Fixed the main window staying visible after closing it, reopening the executable, and closing it again. Relaunch requests now restore the existing window through Tauri so its visibility state stays synchronized.
- Simplified the workspace to Today, Focus, and Review, with app classification and settings under Preferences.
- Combined session history, time breakdowns, and the timeline in Review. Goal outcomes lead session reflections; the app-based focus score is available in optional details.

## 0.1.3 — 2026-09-22

- Added a compact, movable focus timer that appears when the main window is minimized or sent to the tray during a session.
- The timer stays above other windows without taking focus and opens the full focus view with one click.
- The timer hides when the main window returns or the session finishes.

## 0.1.2 — 2026-09-14

- Added an optional Windows black-and-white screen mode for focus sessions.
- Added a per-session setup option and a live control for switching between grayscale and color.
- Restores the previous Windows screen color effect when a session is paused, ended, completed, or the app exits.
- Added a saved preference for starting new focus sessions in black and white.

## 0.1.1 — 2026-09-12

- Fixed a native UI deadlock caused by updating the Windows tray while holding the tracker state lock.
- Moved SQLite-backed frontend commands off the native window thread so a busy read or checkpoint cannot stop Windows message processing.
- Prevented recurring dashboard refreshes from overlapping when a previous request is still running.
- Collapsed adjacent 30-second durability checkpoints before sending activity to the UI.
- Reduced the normal dashboard query window from 30 days to the seven days it displays. Longer ranges load only when requested.
