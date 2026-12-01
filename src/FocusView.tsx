import { useEffect, useState } from "react";
import {
  Pause,
  Play,
  Square,
  Blend,
  Clock3,
  Monitor,
  RotateCcw,
  Check,
} from "lucide-react";
import { clock, duration } from "./analytics";
import type { Snapshot } from "./types";

type Run = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
export default function FocusView({
  data,
  run,
  connected,
  onReview,
}: {
  data: Snapshot;
  run: Run;
  connected: boolean;
  onReview: () => void;
}) {
  const [minutes, setMinutes] = useState(45);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [rules, setRules] = useState<Record<string, string>>({});
  const [grayscale, setGrayscale] = useState(
    data.settings.grayscale_during_focus,
  );
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  useEffect(() => {
    if (!confirmEnd) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmEnd(false);
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [confirmEnd]);
  const f = data.running;
  const last = data.focuses.find((session) => session.status !== "running");
  const validDuration =
    Number.isInteger(minutes) && minutes >= 1 && minutes <= 720;
  const action = async (command: string, args: Record<string, unknown>) => {
    setBusy(true);
    try {
      return await run(command, args);
    } finally {
      setBusy(false);
    }
  };
  if (f)
    return (
      <section
        className={`focus-live ${f.paused ? "is-paused" : ""}`}
        aria-label="Current focus session"
      >
        <div className="live-heading">
          <span className="live-status">
            <i className={`status-dot ${f.paused ? "paused" : ""}`} />
            {f.paused ? "Session paused" : "Focus in progress"}
          </span>
          <h1>{f.name}</h1>
          {f.goal && <p>{f.goal}</p>}
        </div>
        <div className="timer-dial">
          <svg viewBox="0 0 300 300" aria-hidden="true">
            <circle className="dial-track" cx="150" cy="150" r="141" />
            <circle
              className="dial-progress"
              cx="150"
              cy="150"
              r="141"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={
                100 * Math.min(1, Math.max(0, f.elapsed / f.planned))
              }
            />
          </svg>
          <div className="timer-readout">
            <div className="countdown" role="timer" aria-label="Time remaining">
              {clock(Math.max(0, f.planned - f.elapsed))}
            </div>
            <span>{f.paused ? "Ready when you are" : "Time remaining"}</span>
            <small>{duration(f.planned)} session</small>
          </div>
        </div>
        <div className="focus-controls">
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void action("focus_action", {
                action: f.paused ? "resume" : "pause",
              })
            }
          >
            {f.paused ? <Play size={17} /> : <Pause size={17} />}
            {f.paused ? "Resume" : "Pause"}
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => setConfirmEnd(true)}
          >
            <Square size={15} />
            End session
          </button>
        </div>
        {confirmEnd && (
          <div
            className="end-confirm"
            role="group"
            aria-label="End session confirmation"
          >
            <span>Finish now and review your progress?</span>
            <button className="secondary" onClick={() => setConfirmEnd(false)}>
              Keep focusing
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                const result = await action("focus_action", { action: "end" });
                if (result !== undefined) setConfirmEnd(false);
              }}
            >
              End and review
            </button>
          </div>
        )}
        <button
          className="text-button grayscale-control"
          disabled={busy}
          aria-pressed={f.grayscale}
          onClick={() =>
            void action("set_focus_grayscale", { enabled: !f.grayscale })
          }
        >
          <Blend size={16} />
          Black &amp; white <span>{f.grayscale ? "On" : "Off"}</span>
        </button>
        <p className="live-help">
          Minimize this window to keep a small timer on your screen.
          <br />
          Pausing the timer keeps activity tracking on.
        </p>
      </section>
    );
  return (
    <div className="focus-layout">
      <section className="focus-setup">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!validDuration || busy) return;
            await action("start_focus", {
              input: {
                name: name.trim(),
                goal: goal.trim(),
                minutes,
                allowed: Object.entries(rules)
                  .filter(([, v]) => v === "allowed")
                  .map(([p]) => p),
                distracting: Object.entries(rules)
                  .filter(([, v]) => v === "distracting")
                  .map(([p]) => p),
                grayscale,
              },
            });
          }}
        >
          <label className="session-name-label">
            What are you working on?
            <input
              autoFocus
              required
              maxLength={200}
              placeholder="e.g. Edit the first cut"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            What would you like to accomplish?{" "}
            <span className="optional">Optional</span>
            <textarea
              maxLength={2000}
              placeholder="A specific result to work toward"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </label>
          <fieldset className="duration-field">
            <legend>Time for this session</legend>
            <div className="duration-options">
              {[25, 45, 60, 90].map((n) => (
                <button
                  type="button"
                  aria-pressed={minutes === n}
                  className={minutes === n ? "selected" : ""}
                  key={n}
                  onClick={() => setMinutes(n)}
                >
                  {n}
                  <small>min</small>
                </button>
              ))}
              <label className="custom-minutes">
                <input
                  aria-label="Custom duration in minutes"
                  type="number"
                  min={1}
                  max={720}
                  step={1}
                  value={minutes || ""}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                />
                <small>Custom min</small>
              </label>
            </div>
          </fieldset>
          <label className="check focus-grayscale-option">
            <Blend size={20} aria-hidden="true" />
            <span>
              <strong>Black &amp; white screen</strong>
              <small>Color returns when you pause or end.</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={grayscale}
              onChange={(e) => setGrayscale(e.target.checked)}
            />
          </label>
          <details className="focus-rules">
            <summary>
              Application rules{" "}
              <span className="muted">
                {Object.values(rules).filter((v) => v !== "default").length ||
                  "Optional"}
              </span>
            </summary>
            <p className="footnote muted">
              Choose which apps support this session. Distracting apps trigger a
              reminder; they are never blocked.
            </p>
            <div className="rules-list">
              {data.apps.length ? (
                data.apps.map((a) => (
                  <label className="rule" key={a.process}>
                    <span>{a.name}</span>
                    <select
                      aria-label={`${a.name} focus rule`}
                      value={rules[a.process] ?? "default"}
                      onChange={(e) =>
                        setRules({ ...rules, [a.process]: e.target.value })
                      }
                    >
                      <option value="default">Use classification</option>
                      <option value="allowed">Allowed / focused</option>
                      <option value="distracting">Distracting</option>
                    </select>
                  </label>
                ))
              ) : (
                <p className="muted">
                  Use an app while tracking is on to see it here.
                </p>
              )}
            </div>
          </details>
          <div className="focus-submit">
            <button
              className="primary"
              disabled={
                busy ||
                !connected ||
                !data.settings.tracking_enabled ||
                !name.trim() ||
                !validDuration
              }
            >
              <Play size={16} fill="currentColor" />
              {busy ? "Starting…" : "Start Focus"}
            </button>
            <span>
              {!connected
                ? "Available in the desktop app"
                : !data.settings.tracking_enabled
                  ? "Resume tracking to start"
                  : "One task. Time set aside."}
            </span>
          </div>
        </form>
      </section>
      <aside className="session-plan">
        <h2>Your session</h2>
        <div className="plan-duration">
          <strong>{validDuration ? minutes : "—"}</strong>
          <span>minutes of focus</span>
        </div>
        <h3>{name.trim() || "A little room for your next task"}</h3>
        {goal.trim() && <p className="plan-goal">{goal}</p>}
        <ul className="plan-details">
          <li>
            <Clock3 size={16} />
            <span>
              {validDuration
                ? `Finish around ${new Date(Date.now() + minutes * 60000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                : "Choose 1–720 minutes"}
            </span>
          </li>
          <li>
            <Blend size={16} />
            <span>
              {grayscale
                ? "Screen turns black & white"
                : "Screen stays in color"}
            </span>
          </li>
          <li>
            <Monitor size={16} />
            <span>A small timer follows when minimized</span>
          </li>
          <li>
            <Check size={16} />
            <span>Review your progress when you finish</span>
          </li>
        </ul>
        {last && (
          <button
            className="reuse-session"
            type="button"
            onClick={() => {
              setName(last.name);
              setGoal(last.goal);
              setMinutes(
                Math.max(1, Math.min(720, Math.round(last.planned / 60000))),
              );
              setRules(
                Object.fromEntries([
                  ...last.allowed.map((p) => [p, "allowed"]),
                  ...last.distracting.map((p) => [p, "distracting"]),
                ]),
              );
            }}
          >
            <RotateCcw size={16} />
            <span>
              Use last session<small>{last.name}</small>
            </span>
          </button>
        )}
        <button className="text-button review-history-link" onClick={onReview}>
          Review past sessions
        </button>
      </aside>
    </div>
  );
}
