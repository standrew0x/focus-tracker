import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Clock3,
  LayoutDashboard,
  ShieldCheck,
  Target,
} from "lucide-react";
import BrandMark from "./BrandMark";
import { duration } from "./analytics";
import type { Settings } from "./types";

const titles = [
  "See where your time goes",
  "Set a daily focus target",
  "Choose when to start",
];
const presets = [30, 60, 120, 240];

export default function Onboarding({
  settings,
  onFinish,
}: {
  settings: Settings;
  onFinish: (settings: Settings) => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState(
    String(settings.daily_focus_target / 60_000),
  );
  const [custom, setCustom] = useState(!presets.includes(Number(target)));
  const [startup, setStartup] = useState(settings.startup_enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const minutes = Number(target);
  const validTarget =
    Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440;

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  async function finish(tracking: boolean) {
    if (!validTarget || busy) return;
    setBusy(true);
    setError("");
    try {
      await onFinish({
        ...settings,
        daily_focus_target: minutes * 60_000,
        startup_enabled: startup,
        detailed: false,
        onboarded: true,
        tracking_enabled: tracking,
        pause_until: null,
      });
    } catch (reason) {
      setError(`Setup couldn't be saved. ${String(reason)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onboarding-backdrop">
      <section
        className="onboarding panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-title"
      >
        <div className="setup-main">
          <div className="setup-brand">
            <BrandMark />
            <strong>Focus Tracker</strong>
          </div>
          <div
            className="setup-progress"
            aria-label={`Step ${step + 1} of ${titles.length}`}
          >
            {titles.map((title, index) => (
              <i key={title} className={index <= step ? "reached" : ""} />
            ))}
          </div>
          <div className="setup-heading">
            <span className="muted">
              Step {step + 1} of {titles.length}
            </span>
            <h1 ref={heading} tabIndex={-1} id="setup-title">
              {titles[step]}
            </h1>
          </div>
          {step === 0 && (
            <>
              <p>
                See which apps take up your day, then set aside time for one
                task.
              </p>
              <div className="setup-privacy">
                <ShieldCheck size={22} aria-hidden="true" />
                <div>
                  <strong>App names and time, stored on this PC</strong>
                  <p>
                    Focus Tracker measures time in the foreground app. Window
                    titles are off by default. It never records what you type,
                    your clipboard, or your screen.
                  </p>
                </div>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <p>
                Your target gives Today a benchmark. Change it anytime in
                Settings.
              </p>
              <div
                className="setup-targets"
                role="group"
                aria-label="Daily focus target"
              >
                {presets.map((value) => (
                  <button
                    key={value}
                    aria-pressed={!custom && minutes === value}
                    onClick={() => {
                      setTarget(String(value));
                      setCustom(false);
                    }}
                  >
                    {value < 60 ? "30 min" : `${value / 60} hr`}
                  </button>
                ))}
                <button aria-pressed={custom} onClick={() => setCustom(true)}>
                  Custom
                </button>
              </div>
              {custom && (
                <label className="setup-custom">
                  Minutes per day
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    step={1}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    aria-describedby="setup-target-help"
                    aria-invalid={!validTarget}
                  />
                  <small id="setup-target-help">
                    Enter a whole number from 1 to 1,440.
                  </small>
                </label>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <p>
                Start recording app time now, or explore first and turn tracking
                on from the bottom bar when ready.
              </p>
              <label className="check setup-startup">
                <input
                  type="checkbox"
                  checked={startup}
                  disabled={busy}
                  onChange={(e) => setStartup(e.target.checked)}
                />
                <span>
                  <strong>Open Focus Tracker when I sign in</strong>
                  <small>It starts quietly in the Windows system tray.</small>
                </span>
              </label>
              <p className="setup-tray">
                Closing the window leaves Focus Tracker in the tray. Use Pause
                Tracking to stop recording, or Quit to exit.
              </p>
            </>
          )}
          {error && (
            <p className="banner error setup-error" role="alert">
              {error}
            </p>
          )}
          <div className="onboarding-footer">
            {step > 0 && (
              <button
                className="ghost"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setStep(step - 1);
                }}
              >
                Back
              </button>
            )}
            <div className="setup-actions">
              {step < 2 ? (
                <button
                  className="primary"
                  disabled={step === 1 && !validTarget}
                  onClick={() => setStep(step + 1)}
                >
                  Continue <ArrowRight size={16} />
                </button>
              ) : (
                <>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void finish(false)}
                  >
                    Explore first
                  </button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void finish(true)}
                  >
                    {busy ? "Saving…" : "Start tracking"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        <aside className="setup-guide" aria-label="What you can do">
          <h2>Your workspace</h2>
          <dl>
            <div>
              <LayoutDashboard size={18} />
              <dt>Today</dt>
              <dd>See your activity and daily progress.</dd>
            </div>
            <div>
              <Target size={18} />
              <dt>Focus</dt>
              <dd>Choose a task and give it a timer.</dd>
            </div>
            <div>
              <Clock3 size={18} />
              <dt>Review</dt>
              <dd>See what you finished and where time went.</dd>
            </div>
          </dl>
          {step > 0 && validTarget && (
            <p className="setup-target-summary">
              <strong>{duration(minutes * 60_000)}</strong>
              <span>daily focus target</span>
            </p>
          )}
        </aside>
      </section>
    </div>
  );
}
