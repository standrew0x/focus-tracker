import { useState } from "react";
import { Pause, Play, Square, Target, ArrowRight, Blend } from "lucide-react";
import { clock, duration } from "./analytics";
import { Sessions } from "./components";
import type { Snapshot, Focus } from "./types";
type Run = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
export default function FocusView({
  data,
  run,
  onSelect,
  connected,
}: {
  data: Snapshot;
  run: Run;
  onSelect: (f: Focus) => void;
  connected: boolean;
}) {
  const [minutes, setMinutes] = useState(45),
    [name, setName] = useState(""),
    [goal, setGoal] = useState(""),
    [rules, setRules] = useState<Record<string, string>>({}),
    [grayscale, setGrayscale] = useState(
      data.settings.grayscale_during_focus,
    ),
    [busy, setBusy] = useState(false);
  const f = data.running;
  if (f)
    return (
      <div className="focus-live">
        <span className="tag">
          <span className={`status-dot ${f.paused ? "paused" : ""}`} />
          {f.paused
            ? "Session paused"
            : "A little less noise. A little more progress."}
        </span>
        <h1>{f.name}</h1>
        <p>{f.goal || "One thing at a time."}</p>
        <div className={`countdown ${f.paused ? "muted" : ""}`}>
          {clock(f.planned - f.elapsed)}
        </div>
        <span className="eyebrow">
          {f.paused ? "READY WHEN YOU ARE" : "TIME REMAINING"}
        </span>
        <div className="focus-controls">
          <button
            className="primary"
            onClick={() =>
              void run("focus_action", {
                action: f.paused ? "resume" : "pause",
              })
            }
          >
            {f.paused ? <Play size={17} /> : <Pause size={17} />}{" "}
            {f.paused ? "Resume" : "Pause"}
          </button>
          <button
            className="secondary"
            onClick={() => void run("focus_action", { action: "end" })}
          >
            <Square size={15} />
            End session
          </button>
          <button
            className="secondary"
            onClick={() =>
              void run("set_focus_grayscale", { enabled: !f.grayscale })
            }
          >
            <Blend size={16} />
            {f.grayscale ? "Use color" : "Black & white"}
          </button>
        </div>
        <p className="footnote muted">
          {duration(f.elapsed)} observed · Sleep and lock gaps suspend the
          timer.
          <br />
          Tracking continues during a timer pause; use Pause Tracking for
          privacy.
        </p>
      </div>
    );
  return (
    <>
      <div className="focus-layout">
        <section className="panel focus-setup">
          <span className="eyebrow">
            <Target size={15} />
            INTENTIONAL TIME
          </span>
          <h2>What deserves your attention?</h2>
          <p className="muted">Choose one thing. Give it some space.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await run("start_focus", {
                  input: {
                    name,
                    goal,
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
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Session name
              <input
                autoFocus
                required
                maxLength={200}
                placeholder="Edit Pinecone video"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Optional goal
              <textarea
                maxLength={2000}
                placeholder="What would meaningful progress look like?"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </label>
            <label>Duration</label>
            <div className="duration-options">
              {[25, 45, 60, 90].map((n) => (
                <button
                  type="button"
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
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                />
                <small>custom min</small>
              </label>
            </div>
            <label className="check focus-grayscale-option">
              <input
                type="checkbox"
                checked={grayscale}
                onChange={(e) => setGrayscale(e.target.checked)}
              />
              <span>
                <strong>Make the screen black &amp; white</strong>
                <small>
                  Color returns when you pause or end the session.
                </small>
              </span>
            </label>
            <details>
              <summary>
                Application rules <span className="muted">Optional</span>
              </summary>
              <p className="footnote muted">
                Productive apps count as focused by default. Override an app for
                this session. Reminders never block your applications.
              </p>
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
                  Apps appear after they have been observed.
                </p>
              )}
            </details>
            <button
              className="primary wide"
              disabled={
                busy ||
                !connected ||
                !data.settings.tracking_enabled ||
                !name.trim()
              }
            >
              <Play size={15} fill="currentColor" />
              {busy ? "Starting…" : "Start Focus"}
              <ArrowRight size={16} />
            </button>
            {!data.settings.tracking_enabled && (
              <p className="footnote muted">
                Resume tracking to start a focus session.
              </p>
            )}
          </form>
        </section>
        <aside className="focus-aside">
          <div className="orbit">
            <div />
            <Target size={36} />
          </div>
          <h2>
            Protect the time
            <br />
            that matters.
          </h2>
          <p>
            A focus session connects your intention to your actual activity.
            You’ll see what helped, what interrupted, and how it went.
          </p>
          <div className="quiet-note">
            Your timer and tracking live in the desktop app. Closing this window
            keeps your session going in the tray.
          </div>
        </aside>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <h2>Session history</h2>
          <span className="muted">{data.focuses.length} sessions</span>
        </div>
        <Sessions
          focuses={data.focuses
            .filter((f) => f.status !== "running")
            .slice(0, 30)}
          onSelect={onSelect}
        />
      </section>
    </>
  );
}
