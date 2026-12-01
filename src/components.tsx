import {
  ArrowUpRight,
  Clock3,
  Target,
  Moon,
  Shuffle,
  Monitor,
  Play,
  ChevronRight,
} from "lucide-react";
import type { Application, Focus, Slice } from "./types";
import { duration, merge, summarize, time, focusScore } from "./analytics";
export const colors = [
  "#b9e28f",
  "#95bdd4",
  "#b4a1d9",
  "#d5b07c",
  "#cd94a2",
  "#8dbcb0",
  "#b7bab6",
];
const outcomeLabels: Record<string, string> = {
  yes: "Goal reached",
  partially: "Partial progress",
  no: "Not reached",
};
export function Empty({
  title = "No activity yet",
  text = "Use your computer with tracking on to see your activity here.",
}: {
  title?: string;
  text?: string;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Clock3 size={25} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export function Stats({
  rows,
  apps,
  sessionCount,
}: {
  rows: Slice[];
  apps: Application[];
  sessionCount?: number;
}) {
  const s = summarize(rows, apps);
  return (
    <div className="stats">
      {[
        {
          label: "Active time",
          value: duration(s.active),
          icon: Monitor,
          detail: "Foreground application use",
        },
        {
          label: "Focused time",
          value: duration(s.focused),
          icon: Target,
          detail: `${Math.round(s.focusPercent)}% of active time`,
          green: true,
        },
        {
          label: "Distracted time",
          value: duration(s.distracted),
          icon: Shuffle,
          detail: "Classified distracting activity",
        },
        {
          label: "Idle time",
          value: duration(s.idle),
          icon: Moon,
          detail:
            sessionCount === undefined
              ? "After your idle threshold"
              : `${sessionCount} focus session${sessionCount === 1 ? "" : "s"} today`,
        },
      ].map(({ label, value, icon: Icon, detail, green }) => (
        <div className={`stat ${green ? "green" : ""}`} key={label}>
          <div className="eyebrow">
            <Icon size={15} />
            {label}
          </div>
          <strong>{value}</strong>
          <span>{detail}</span>
        </div>
      ))}
    </div>
  );
}
export function Usage({
  rows,
  apps,
  onApp,
  limit = 8,
}: {
  rows: Slice[];
  apps: Application[];
  onApp: (p: string) => void;
  limit?: number;
}) {
  const s = summarize(rows, apps);
  return (
    <>
      {!s.usage.length ? (
        <Empty />
      ) : (
        <>
          <div className="usage-stack" aria-label="Share of active time">
            {s.usage.map((a, i) => (
              <div
                key={a.process}
                style={{
                  width: `${a.percent}%`,
                  background: colors[i % colors.length],
                }}
                title={`${a.name}: ${duration(a.ms)} (${a.percent.toFixed(1)}%)`}
              />
            ))}
          </div>
          <div className="usage-list">
            {s.usage.slice(0, limit).map((a, i) => (
              <button
                className="usage-row"
                key={a.process}
                onClick={() => onApp(a.process)}
              >
                <span
                  className="app-glyph"
                  style={{
                    color: colors[i % colors.length],
                    background: `${colors[i % colors.length]}16`,
                  }}
                >
                  {a.name.substring(0, 2).toUpperCase()}
                </span>
                <span className="app-name">
                  {a.name}
                  <small>{a.category}</small>
                </span>
                <span className="mini-track">
                  <i
                    style={{
                      width: `${a.percent}%`,
                      background: colors[i % colors.length],
                    }}
                  />
                </span>
                <span className="number">{duration(a.ms)}</span>
                <span className="muted percent">{a.percent.toFixed(1)}%</span>
                <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
export function Timeline({
  rows,
  apps,
  limit = 100,
}: {
  rows: Slice[];
  apps: Application[];
  limit?: number;
}) {
  const entries = merge(rows);
  const names = new Map(apps.map((a) => [a.process, a.name]));
  return entries.length ? (
    <>
      <div className="timeline">
        {entries
          .slice(-limit)
          .reverse()
          .map((r, i) => (
            <div className="timeline-row" key={`${r.start}-${i}`}>
              <span className="time">
                {time(r.start)} <span>—</span> {time(r.end)}
              </span>
              <div
                className={`timeline-dot ${r.idle ? "idle" : r.focus_kind === "focused" ? "focused" : ""}`}
              />
              <span className="timeline-name">
                {r.idle ? "Idle" : (names.get(r.process ?? "") ?? r.process)}
                {r.title && <small>{r.title}</small>}
              </span>
              {r.focus_kind === "focused" && (
                <span className="tag">Focused</span>
              )}
              <span className="muted">{duration(r.end - r.start)}</span>
            </div>
          ))}
      </div>
      {entries.length > limit && (
        <p className="muted footnote">
          Showing the latest {limit} intervals. Export JSON for the full
          history.
        </p>
      )}
    </>
  ) : (
    <Empty
      title="No activity in this range"
      text="Application switches and idle periods will form a timeline here."
    />
  );
}
export function Sessions({
  focuses,
  onSelect,
}: {
  focuses: Focus[];
  onSelect: (f: Focus) => void;
}) {
  return focuses.length ? (
    <div className="sessions">
      {focuses.map((f) => (
        <button className="session-row" key={f.id} onClick={() => onSelect(f)}>
          <span className="session-icon">
            <Target size={18} />
          </span>
          <span className="app-name">
            {f.name}
            {f.goal && <small className="session-goal">{f.goal}</small>}
            <small>
              {new Date(f.start).toLocaleDateString([], {
                month: "short",
                day: "numeric",
              })}{" "}
              · {time(f.start)} · {f.status}
            </small>
          </span>
          <span className={`session-outcome ${f.goal_status || "unreviewed"}`}>
            {outcomeLabels[f.goal_status] ?? "Reflect"}
          </span>
          <span>{duration(f.elapsed)}</span>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  ) : (
    <Empty
      title="No focus sessions yet"
      text="Start a session in Focus. Your progress and reflections will appear here."
    />
  );
}
export function FocusSummary({
  focus,
  rows,
  apps,
}: {
  focus: Focus;
  rows: Slice[];
  apps: Application[];
}) {
  const s = summarize(rows, apps);
  const score = focusScore(s.focused, focus.elapsed, s.switches, focus.penalty);
  return (
    <>
      <div className="summary-grid">
        {[
          ["Observed duration", duration(focus.elapsed)],
          ["Focused", duration(s.focused)],
          ["Distracted", duration(s.distracted)],
          ["Idle", duration(s.idle)],
          ["Neutral", duration(s.neutral)],
          ["App switches", s.switches],
        ].map(([l, v]) => (
          <div key={l}>
            <span>{l}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="summary-score">
        <span>Focus score</span>
        <strong>{Math.round(score)}%</strong>
      </div>
      <p className="footnote muted">
        Based on time in apps classified as productive or allowed for this
        session. It does not measure the quality of your work. Focused ÷
        observed time × 100
        {focus.penalty > 0
          ? `, minus ${focus.penalty} points per switch after 10 (capped at 20 points)`
          : ". No switch penalty"}
        . A personal guide, not a scientific measure.
      </p>
      {s.usage[0] && (
        <p className="muted">
          Most-used app: <strong>{s.usage[0].name}</strong> ·{" "}
          {duration(s.usage[0].ms)}
        </p>
      )}
    </>
  );
}
export function StartButton({
  onClick,
  disabled = false,
  running = false,
}: {
  onClick: () => void;
  disabled?: boolean;
  running?: boolean;
}) {
  return (
    <button className="primary" disabled={disabled} onClick={onClick}>
      <Play size={15} fill="currentColor" />
      {running ? "Return to session" : "Start Focus Session"}
    </button>
  );
}
