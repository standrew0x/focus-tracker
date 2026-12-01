import { useEffect, useState } from "react";
import BrandMark from "./BrandMark";
import { Download, Shield, Trash2, Check } from "lucide-react";
import type { Settings, Snapshot } from "./types";
type Run = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
export function SettingsView({
  data,
  run,
  connected,
}: {
  data: Snapshot;
  run: Run;
  connected: boolean;
}) {
  const [s, setS] = useState<Settings>(data.settings),
    [saved, setSaved] = useState(false),
    [confirmation, setConfirmation] = useState(""),
    [deleting, setDeleting] = useState(false),
    [section, setSection] = useState("General"),
    [saving, setSaving] = useState(false);
  const preferenceValues = (value: Settings) => {
    const { tracking_enabled, pause_until, ...preferences } = value;
    return JSON.stringify(preferences);
  };
  const dirty = preferenceValues(s) !== preferenceValues(data.settings);
  useEffect(() => {
    document.documentElement.dataset.theme = s.appearance;
    return () => {
      document.documentElement.dataset.theme = data.settings.appearance;
    };
  }, [s.appearance, data.settings.appearance]);
  const update = (p: Partial<Settings>) => {
    setS({ ...s, ...p });
    setSaved(false);
  };
  return (
    <div className="settings-workspace">
      <div
        className="settings-navigation"
        role="group"
        aria-label="Settings sections"
      >
        {["General", "Tracking & privacy", "Data"].map((label) => (
          <button
            key={label}
            aria-pressed={section === label}
            onClick={() => setSection(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="settings-grid">
        <section
          className="panel preferences-panel"
          hidden={section === "Data"}
        >
          <div className="panel-heading">
            <h2>{section}</h2>
            <Shield size={18} />
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              const result = await run("save_settings", {
                settings: {
                  ...s,
                  tracking_enabled: data.settings.tracking_enabled,
                  pause_until: data.settings.pause_until,
                },
              });
              setSaved(result !== undefined);
              setSaving(false);
            }}
          >
            <fieldset
              className="settings-fields"
              hidden={section !== "General"}
            >
              <label>
                Daily focus target <span className="muted">hours</span>
                <input
                  type="number"
                  min={0.1}
                  max={24}
                  step={0.1}
                  value={s.daily_focus_target / 3600000}
                  onChange={(e) =>
                    update({
                      daily_focus_target: Math.round(
                        Number(e.target.value) * 3600000,
                      ),
                    })
                  }
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.startup_enabled}
                  onChange={(e) =>
                    update({ startup_enabled: e.target.checked })
                  }
                />
                <span>Launch quietly when Windows starts</span>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.notifications}
                  onChange={(e) => update({ notifications: e.target.checked })}
                />
                <span>Gentle focus reminders and completion notifications</span>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.grayscale_during_focus}
                  onChange={(e) =>
                    update({ grayscale_during_focus: e.target.checked })
                  }
                />
                <span>Start new focus sessions in black &amp; white</span>
              </label>
              <label>
                Appearance
                <select
                  value={s.appearance}
                  onChange={(e) => update({ appearance: e.target.value })}
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </label>
            </fieldset>
            <fieldset
              className="settings-fields"
              hidden={section !== "Tracking & privacy"}
            >
              <label>
                Idle grace period <span className="muted">minutes</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={s.idle_threshold / 60000}
                  onChange={(e) =>
                    update({ idle_threshold: Number(e.target.value) * 60000 })
                  }
                />
                <small>
                  Time after this threshold is idle. Earlier time remains
                  active.
                </small>
              </label>
              <label>
                Privacy mode
                <select
                  value={s.detailed ? "detailed" : "basic"}
                  onChange={(e) =>
                    update({ detailed: e.target.value === "detailed" })
                  }
                >
                  <option value="basic">
                    Basic — application names and duration
                  </option>
                  <option value="detailed">
                    Detailed — also save window titles
                  </option>
                </select>
                <small>
                  Changing to Basic stops new title collection. Existing titles
                  remain until you delete history.
                </small>
              </label>
              <details className="score-preferences">
                <summary>Focus score settings</summary>
                <label>
                  Points deducted per switch after 10
                  <input
                    type="number"
                    min={0}
                    max={2}
                    step={0.1}
                    value={s.switch_penalty}
                    onChange={(e) =>
                      update({ switch_penalty: Number(e.target.value) })
                    }
                  />
                  <small>
                    Default 0. Total penalty capped at 20 points. Applies to new
                    sessions.
                  </small>
                </label>
              </details>
            </fieldset>
            <div className="settings-save">
              <span role="status">
                {saved && !dirty
                  ? "All changes saved"
                  : dirty
                    ? "You have unsaved changes"
                    : "Preferences are up to date"}
              </span>
              <button
                className="primary"
                disabled={!connected || saving || !dirty}
              >
                {saved ? <Check size={16} /> : null}
                {saving
                  ? "Saving…"
                  : saved && !dirty
                    ? "Preferences saved"
                    : "Save preferences"}
              </button>
            </div>
          </form>
        </section>
        <div className="settings-data" hidden={section !== "Data"}>
          <section className="panel">
            <span className="eyebrow">
              <Shield size={15} />
              Stored on this computer
            </span>
            <h2>Your activity data</h2>
            <p className="muted">
              No accounts, telemetry, screenshots, keystrokes, clipboard
              capture, or cloud uploads. Activity stays on this computer.
            </p>
            <label>
              Database location<code className="path">{data.database}</code>
            </label>
            <p className="footnote muted">
              SQLite with crash recovery. Back up after quitting the app to
              include all checkpoints.
            </p>
          </section>
          <section className="panel">
            <h2>Take your history with you</h2>
            <p className="muted">
              JSON includes activity, sessions, app rules and preferences. CSV
              contains activity intervals.
            </p>
            <div className="row">
              <button
                className="secondary"
                disabled={!connected}
                onClick={() => void run("export_data", { format: "json" })}
              >
                <Download size={16} />
                Export JSON
              </button>
              <button
                className="secondary"
                disabled={!connected}
                onClick={() => void run("export_data", { format: "csv" })}
              >
                <Download size={16} />
                Export CSV
              </button>
            </div>
          </section>
          <section className="panel danger-panel">
            <h2>Delete activity history</h2>
            <p className="muted">
              Permanently removes activity and focus sessions from this
              computer. App classifications and preferences are kept.
            </p>
            {deleting ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const result = await run("delete_history", { confirmation });
                  if (result !== undefined) {
                    setDeleting(false);
                    setConfirmation("");
                  }
                }}
              >
                <label>
                  Type DELETE to confirm
                  <input
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                  />
                </label>
                <div className="row">
                  <button
                    className="danger"
                    disabled={confirmation !== "DELETE" || !!data.running}
                  >
                    Delete permanently
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => setDeleting(false)}
                  >
                    Cancel
                  </button>
                </div>
                {data.running && (
                  <p className="muted">End the active focus session first.</p>
                )}
              </form>
            ) : (
              <button
                className="danger"
                disabled={!connected}
                onClick={() => setDeleting(true)}
              >
                <Trash2 size={15} />
                Delete history…
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
export function Onboarding({
  settings,
  onStart,
}: {
  settings: Settings;
  onStart: (s: Settings) => Promise<void>;
}) {
  const [step, setStep] = useState(0),
    [s, setS] = useState(settings),
    [busy, setBusy] = useState(false);
  const titles = [
    "Understand your time.",
    "Activity, with privacy.",
    "Make room for focused work.",
    "A pause is part of the day.",
    "Ready when you are.",
  ];
  return (
    <div className="onboarding-backdrop">
      <section
        className="onboarding panel"
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to Focus Tracker"
      >
        <BrandMark large />
        <span className="eyebrow">Welcome to Focus Tracker</span>
        <h1>{titles[step]}</h1>
        {step === 0 ? (
          <p>
            See where your time goes, and protect the time that matters. A calm,
            private space for a more intentional day.
          </p>
        ) : step === 1 ? (
          <>
            <p>
              We measure the application in the foreground and how long since
              your last input. Only foreground use counts.
            </p>
            <div className="privacy-note">
              <Shield size={24} />
              <span>
                No keystrokes. No screenshots.
                <br />
                No clipboard. No cloud uploads.
                <br />
                Window titles are off by default.
              </span>
            </div>
            <p className="footnote muted">
              Tracking starts only when you finish this setup. You can pause it
              at any time.
            </p>
          </>
        ) : step === 2 ? (
          <>
            <p>How much focused work would you like to complete each day?</p>
            <div className="duration-options">
              {[2, 3, 4, 5].map((h) => (
                <button
                  key={h}
                  className={
                    s.daily_focus_target === h * 3600000 ? "selected" : ""
                  }
                  onClick={() =>
                    setS({ ...s, daily_focus_target: h * 3600000 })
                  }
                >
                  {h}
                  <small>hours</small>
                </button>
              ))}
            </div>
            <label>
              Custom daily target (hours)
              <input
                type="number"
                min={0.1}
                max={24}
                step={0.1}
                value={s.daily_focus_target / 3600000}
                onChange={(e) =>
                  setS({
                    ...s,
                    daily_focus_target: Number(e.target.value) * 3600000,
                  })
                }
              />
            </label>
          </>
        ) : step === 3 ? (
          <>
            <p>
              After this much time without mouse or keyboard activity, new time
              is recorded as idle.
            </p>
            <label>
              Idle threshold (minutes)
              <input
                type="number"
                min={1}
                max={60}
                value={s.idle_threshold / 60000}
                onChange={(e) =>
                  setS({ ...s, idle_threshold: Number(e.target.value) * 60000 })
                }
              />
            </label>
            <p className="footnote muted">
              The threshold is a grace period. Lock and sleep gaps are excluded.
            </p>
          </>
        ) : (
          <>
            <p>
              Focus Tracker can launch quietly in the system tray when you sign
              in to Windows.
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={s.startup_enabled}
                onChange={(e) =>
                  setS({ ...s, startup_enabled: e.target.checked })
                }
              />
              Launch automatically with Windows
            </label>
            <p className="footnote muted">
              Close the window to keep tracking in the tray. Choose Quit in the
              tray menu to stop the app.
            </p>
          </>
        )}
        <div className="onboarding-footer">
          <span className="step-dots">
            {titles.map((_, i) => (
              <i className={i === step ? "selected" : ""} key={i} />
            ))}
          </span>
          <div className="row">
            {step > 0 && (
              <button className="ghost" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                if (step < 4) {
                  setStep(step + 1);
                  return;
                }
                setBusy(true);
                try {
                  await onStart({
                    ...s,
                    onboarded: true,
                    tracking_enabled: true,
                  });
                } finally {
                  setBusy(false);
                }
              }}
            >
              {step < 4 ? "Continue" : busy ? "Starting…" : "Start Tracking"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
