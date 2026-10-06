# Changelog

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
