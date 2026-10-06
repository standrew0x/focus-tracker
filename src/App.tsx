import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  LayoutDashboard,
  Activity,
  Target,
  ChartNoAxesCombined,
  AppWindow,
  Settings2,
  Search,
  Shield,
  Pause,
  Play,
  ChevronRight,
  ArrowUpRight,
  X,
  CalendarDays,
  Command,
  Check,
  Sun,
  Info,
} from "lucide-react";
import {
  empty,
  defaults,
  type Snapshot,
  type Focus,
  type Slice,
} from "./types";
import {
  addDays,
  clip,
  daily,
  dateKey,
  dayStart,
  duration,
  merge,
  range,
  summarize,
} from "./analytics";
import {
  colors,
  Empty,
  FocusSummary,
  Sessions,
  StartButton,
  Stats,
  Timeline,
  Usage,
} from "./components";
import FocusView from "./FocusView";
import MiniTimer from "./MiniTimer";
import { Onboarding, SettingsView } from "./SettingsView";

const nav = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Activity", icon: Activity },
  { name: "Focus", icon: Target },
  { name: "Analytics", icon: ChartNoAxesCombined },
  { name: "Apps", icon: AppWindow },
  { name: "Settings", icon: Settings2 },
];
const descriptions: Record<string, string> = {
  Dashboard: "A clearer picture of your day.",
  Activity: "The rhythm of your day, one application at a time.",
  Focus: "Create a little space for your best work.",
  Analytics: "See the patterns behind your time.",
  Apps: "Every application has a place in your day.",
  Settings: "Make Focus Tracker work for you.",
};
const desktop = isTauri();
function Reminder() {
  const [message, setMessage] = useState(
    "A moment to return to your intention.",
  );
  useEffect(() => {
    const p = listen<string>("notice", (e) => setMessage(e.payload));
    return () => {
      void p.then((f) => f());
    };
  }, []);
  return (
    <div className="reminder">
      <Target size={25} />
      <span className="eyebrow">FOCUS TRACKER</span>
      <p>{message}</p>
      <small>Local reminder · closes automatically</small>
    </div>
  );
}
export default function App() {
  if (location.hash === "#reminder") return <Reminder />;
  if (location.hash === "#mini") return <MiniTimer />;
  return <Workspace />;
}
function Workspace() {
  const [page, setPage] = useState("Dashboard"),
    [data, setData] = useState<Snapshot>(empty),
    [loaded, setLoaded] = useState(!desktop),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [preset, setPreset] = useState("Today"),
    [from, setFrom] = useState(dateKey(new Date())),
    [to, setTo] = useState(dateKey(new Date())),
    [search, setSearch] = useState(""),
    [selectedApp, setSelectedApp] = useState<string | null>(null);
  const [selectedFocus, setSelectedFocus] = useState<Focus | null>(null),
    [focusRows, setFocusRows] = useState<Slice[]>([]),
    [outcome, setOutcome] = useState(""),
    [notes, setNotes] = useState(""),
    [palette, setPalette] = useState(false),
    [pauseMenu, setPauseMenu] = useState(false);
  const today = dayStart(),
    tomorrow = addDays(today, 1),
    [start, end] = range(preset, from, to),
    validRange =
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      end > start &&
      end - start <= 365 * 86400000;
  const pageUsesRange = ["Activity", "Analytics", "Apps"].includes(page),
    queryStart = Math.min(
      addDays(today, -6),
      pageUsesRange && validRange ? start : today,
      selectedApp ? addDays(today, -29) : today,
    ),
    queryEnd = Math.max(tomorrow, pageUsesRange && validRange ? end : tomorrow);
  const query = useRef({ start: queryStart, end: queryEnd });
  const refreshInFlight = useRef(false);
  query.current = { start: queryStart, end: queryEnd };
  const refresh = useCallback(async () => {
    if (!desktop || refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const result = await invoke<Snapshot>("snapshot", query.current);
      setData(result);
      setLoaded(true);
    } catch (e) {
      setError(String(e));
      setLoaded(true);
    } finally {
      refreshInFlight.current = false;
    }
  }, []);
  const run = useCallback(
    async (
      command: string,
      args?: Record<string, unknown>,
    ): Promise<unknown> => {
      if (!desktop) {
        setError(
          "Open the Windows desktop app to track activity and save changes.",
        );
        return undefined;
      }
      try {
        setError("");
        const result = await invoke(command, args);
        if (command === "export_data" && result)
          setNotice(`Export saved to ${result}`);
        await refresh();
        return result;
      } catch (e) {
        setError(String(e));
        return undefined;
      }
    },
    [refresh],
  );
  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 2000);
    return () => clearInterval(interval);
  }, [refresh, queryStart, queryEnd]);
  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.appearance;
  }, [data.settings.appearance]);
  useEffect(() => {
    if (!desktop) return;
    const registrations = [
      listen<string>("navigate", (e) => setPage(e.payload)),
      listen<string>("notice", (e) => setNotice(e.payload)),
    ];
    return () => {
      registrations.forEach((p) => void p.then((f) => f()));
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 10000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if (e.key === "Escape") {
        setPalette(false);
        setSelectedFocus(null);
        setSelectedApp(null);
        setPauseMenu(false);
      }
      if (e.key === "Tab") {
        const modal = document.querySelector('[role="dialog"]');
        if (modal) {
          const inputs = Array.from(
            modal.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input,select,textarea,[tabindex="0"]',
            ),
          ).filter((e) => e.offsetParent !== null);
          const first = inputs[0],
            last = inputs.at(-1);
          if (
            e.shiftKey &&
            (document.activeElement === first ||
              !modal.contains(document.activeElement))
          ) {
            e.preventDefault();
            last?.focus();
          } else if (
            !e.shiftKey &&
            (document.activeElement === last ||
              !modal.contains(document.activeElement))
          ) {
            e.preventDefault();
            first?.focus();
          }
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  const rows = useMemo(
    () => (validRange ? clip(data.slices, start, end) : []),
    [data.slices, start, end, validRange],
  );
  const todayRows = useMemo(
    () => clip(data.slices, today, tomorrow),
    [data.slices, today, tomorrow],
  );
  const stats = summarize(todayRows, data.apps);
  const goal = data.settings.daily_focus_target,
    progress = Math.min(100, (stats.focused / goal) * 100);
  const days = daily(data.slices, data.apps, addDays(today, -6), tomorrow),
    weekFocused = days.reduce((a, d) => a + d.focused, 0);
  const currentApp =
    data.apps.find((a) => a.process === data.current?.process)?.name ??
    data.current?.process;
  const tracking =
    desktop &&
    data.settings.tracking_enabled &&
    data.settings.onboarded &&
    !data.error;
  const status = !desktop
    ? "Desktop preview"
    : data.error
      ? "Tracking stopped"
      : !data.settings.onboarded
        ? "Ready to begin"
        : !tracking
          ? "Tracking paused"
          : !data.current?.available
            ? "Waiting for activity"
            : data.current.idle_ms >= data.settings.idle_threshold
              ? "Idle"
              : "Tracking active";
  const openApp = (p: string) => setSelectedApp(p);
  const selectFocus = async (f: Focus) => {
    setSelectedFocus(f);
    setOutcome(f.goal_status);
    setNotes(f.notes);
    setFocusRows([]);
    if (desktop) {
      try {
        setFocusRows(await invoke<Slice[]>("session_activity", { id: f.id }));
      } catch (e) {
        setError(String(e));
      }
    }
  };
  const activeRef = useRef<number | null>(null);
  useEffect(() => {
    if (activeRef.current && !data.running) {
      const completed = data.focuses.find((f) => f.id === activeRef.current);
      if (completed) void selectFocus(completed);
    }
    activeRef.current = data.running?.id ?? null;
  }, [data.running, data.focuses]);
  const sessionCount = data.focuses.filter(
    (f) => f.start >= today && f.start < tomorrow,
  ).length;
  const dayPicker = (
    <div className="date-controls">
      <CalendarDays size={15} />
      <select
        aria-label="Date range"
        value={preset}
        onChange={(e) => setPreset(e.target.value)}
      >
        {["Today", "Yesterday", "Last 7 days", "Last 30 days", "Custom"].map(
          (p) => (
            <option key={p}>{p}</option>
          ),
        )}
      </select>
      {preset === "Custom" && (
        <>
          <input
            aria-label="Start date"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <span>to</span>
          <input
            aria-label="End date"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </>
      )}
    </div>
  );
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">◉</span>
          <span>
            Focus Tracker<small>A little more intention.</small>
          </span>
        </div>
        <button className="search-button" onClick={() => setPalette(true)}>
          <Search size={15} />
          Quick actions<kbd>Ctrl K</kbd>
        </button>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map(({ name, icon: Icon }) => (
            <button
              key={name}
              className={page === name ? "active" : ""}
              onClick={() => setPage(name)}
            >
              <Icon size={18} />
              {name}
              {name === "Focus" && data.running && (
                <span className="status-dot" />
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-goal">
            <div className="row between">
              <Target size={16} />
              <span>Daily focus goal</span>
            </div>
            <strong>
              {duration(stats.focused)}
              <span> / {duration(goal)}</span>
            </strong>
            <div className="progress">
              <i style={{ width: `${progress}%` }} />
            </div>
            <small>{Math.round(progress)}% of your intention</small>
          </div>
          <div className="privacy-badge">
            <Shield size={14} />
            <span>Private. Local. Yours.</span>
          </div>
          <div className="version">
            Focus Tracker <span>v0.1</span>
          </div>
        </div>
      </aside>
      <main>
        <div className="topbar">
          <span>
            Workspace <ChevronRight size={13} /> <strong>{page}</strong>
          </span>
          <div className="row">
            <span className={`tracking-pill ${tracking ? "" : "muted"}`}>
              <i className={`status-dot ${tracking ? "" : "paused"}`} />
              {status}
            </span>
            <button
              className="icon-button"
              aria-label="Quick actions"
              onClick={() => setPalette(true)}
            >
              <Command size={16} />
            </button>
          </div>
        </div>
        <div className="content">
          {(!desktop || error || data.error) && (
            <div
              className={`banner ${error || data.error ? "error" : ""}`}
              role="alert"
            >
              <Info size={17} />
              <span>
                {error ||
                  data.error ||
                  "Browser preview — open the desktop app to record real activity. No sample data is shown."}
              </span>
              {error && (
                <button
                  className="icon-button"
                  aria-label="Dismiss error"
                  onClick={() => setError("")}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          )}
          <header className="page-header">
            <div>
              {page === "Dashboard" && (
                <span className="eyebrow">
                  {new Date().toLocaleDateString([], {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
              )}
              <h1>
                {page === "Dashboard"
                  ? `${new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening"}.`
                  : page}
              </h1>
              <p>{descriptions[page]}</p>
            </div>
            {page !== "Focus" && page !== "Settings" && (
              <StartButton
                onClick={() => setPage("Focus")}
                disabled={!desktop || !loaded}
              />
            )}
          </header>
          {!loaded ? (
            <Empty
              title="Opening your local workspace…"
              text="Connecting to the activity tracker."
            />
          ) : (
            <>
              {page === "Dashboard" && (
                <>
                  <section className="focus-goal-card">
                    <div className="goal-main">
                      <span className="eyebrow">
                        <Target size={16} />
                        FOCUS TODAY
                      </span>
                      <h2>
                        {duration(stats.focused)}{" "}
                        <span>/ {duration(goal)}</span>
                      </h2>
                      <p>
                        {progress >= 100
                          ? "Your daily focus target is reached. Make space for a break."
                          : stats.focused
                            ? "Meaningful progress, one session at a time."
                            : "An open day. Make a little room for what matters."}
                      </p>
                      <div className="progress">
                        <i style={{ width: `${progress}%` }} />
                      </div>
                      <div className="row between">
                        <small>{Math.round(progress)}% of daily target</small>
                        <button
                          className="text-button"
                          onClick={() => setPage("Settings")}
                        >
                          Edit goal <ArrowUpRight size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="week-mini">
                      <span className="eyebrow">YOUR LAST 7 DAYS</span>
                      <div className="week-bars">
                        {days.map((d, i) => (
                          <div
                            key={d.day}
                            title={`${new Date(d.day).toLocaleDateString()}: ${duration(d.focused)} focused`}
                          >
                            <div
                              className={`week-bar ${i === 6 ? "today" : ""}`}
                            >
                              <i
                                style={{
                                  height: `${Math.min(100, (d.focused / goal) * 100)}%`,
                                }}
                              />
                            </div>
                            <span>
                              {new Date(d.day).toLocaleDateString([], {
                                weekday: "narrow",
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                      <small>{duration(weekFocused)} focused this week</small>
                    </div>
                  </section>
                  <Stats
                    rows={todayRows}
                    apps={data.apps}
                    sessionCount={sessionCount}
                  />
                  <div className="dashboard-columns">
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Application usage</h2>
                        <span className="tag subtle">Today</span>
                      </div>
                      <Usage
                        rows={todayRows}
                        apps={data.apps}
                        onApp={openApp}
                      />
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Today’s timeline</h2>
                        <button
                          className="text-button"
                          onClick={() => {
                            setPage("Activity");
                            setPreset("Today");
                          }}
                        >
                          View all <ArrowUpRight size={13} />
                        </button>
                      </div>
                      <Timeline rows={todayRows} apps={data.apps} limit={7} />
                    </section>
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Recent focus sessions</h2>
                      <button
                        className="text-button"
                        onClick={() => setPage("Focus")}
                      >
                        View all <ArrowUpRight size={13} />
                      </button>
                    </div>
                    <Sessions
                      focuses={data.focuses
                        .filter((f) => f.status !== "running")
                        .slice(0, 3)}
                      onSelect={(f) => void selectFocus(f)}
                    />
                  </section>
                </>
              )}
              {page === "Activity" && (
                <>
                  {dayPicker}
                  {!validRange ? (
                    <p className="banner error">
                      Choose a valid range of up to 365 days.
                    </p>
                  ) : (
                    <>
                      <Stats rows={rows} apps={data.apps} />
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>Activity timeline</h2>
                          <span className="muted">
                            {summarize(rows, data.apps).switches} app switches ·
                            latest first
                          </span>
                        </div>
                        <Timeline rows={rows} apps={data.apps} limit={250} />
                      </section>
                    </>
                  )}
                </>
              )}
              {page === "Focus" && (
                <FocusView
                  data={data}
                  run={run}
                  onSelect={(f) => void selectFocus(f)}
                  connected={desktop}
                />
              )}
              {page === "Analytics" && (
                <>
                  {dayPicker}
                  {validRange ? (
                    <Analytics
                      data={data}
                      rows={rows}
                      start={start}
                      end={end}
                      onApp={openApp}
                    />
                  ) : (
                    <p className="banner error">
                      Choose a valid range of up to 365 days.
                    </p>
                  )}
                </>
              )}
              {page === "Apps" && (
                <>
                  <div className="apps-toolbar">
                    <label className="search-field">
                      <Search size={17} />
                      <input
                        aria-label="Search applications"
                        placeholder="Search applications…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    {dayPicker}
                  </div>
                  <section className="panel app-table">
                    {data.apps.length ? (
                      <>
                        <div className="app-table-header">
                          <span>APPLICATION</span>
                          <span>CATEGORY</span>
                          <span>CLASSIFICATION</span>
                          <span>USAGE</span>
                        </div>
                        {data.apps
                          .filter((a) =>
                            `${a.name} ${a.process}`
                              .toLowerCase()
                              .includes(search.toLowerCase()),
                          )
                          .map((a) => (
                            <div className="app-table-row" key={a.process}>
                              <button
                                className="app-name text-button"
                                onClick={() => openApp(a.process)}
                              >
                                {a.name}
                                <small>{a.process}</small>
                              </button>
                              <select
                                aria-label={`${a.name} category`}
                                value={a.category}
                                onChange={(e) =>
                                  void run("save_app", {
                                    app: { ...a, category: e.target.value },
                                  })
                                }
                              >
                                {[
                                  "Productive",
                                  "Communication",
                                  "Entertainment",
                                  "Browsing",
                                  "Utilities",
                                  "Uncategorized",
                                ].map((c) => (
                                  <option key={c}>{c}</option>
                                ))}
                              </select>
                              <select
                                aria-label={`${a.name} classification`}
                                value={a.rating}
                                onChange={(e) =>
                                  void run("save_app", {
                                    app: { ...a, rating: e.target.value },
                                  })
                                }
                              >
                                {["productive", "neutral", "distracting"].map(
                                  (r) => (
                                    <option key={r} value={r}>
                                      {r[0].toUpperCase() + r.slice(1)}
                                    </option>
                                  ),
                                )}
                              </select>
                              <span className="number">
                                {duration(
                                  rows
                                    .filter(
                                      (r) => r.process === a.process && !r.idle,
                                    )
                                    .reduce((n, r) => n + r.end - r.start, 0),
                                )}
                              </span>
                            </div>
                          ))}
                      </>
                    ) : (
                      <Empty
                        title="Your applications will find their way here."
                        text="Use an app while tracking is on. Then classify it as productive, neutral, or distracting."
                      />
                    )}
                  </section>
                </>
              )}
              {page === "Settings" && (
                <SettingsView data={data} run={run} connected={desktop} />
              )}
            </>
          )}
          <footer>
            <span>
              <Shield size={12} /> Stored on this computer
            </span>
            <span>
              {tracking
                ? currentApp
                  ? `Now: ${currentApp}`
                  : "Waiting for foreground activity"
                : "Tracking is paused"}
            </span>
            <div className="pause-control">
              {tracking ? (
                <button
                  className="text-button"
                  onClick={() => setPauseMenu(!pauseMenu)}
                >
                  <Pause size={12} />
                  Pause Tracking
                </button>
              ) : (
                <button
                  className="text-button"
                  disabled={!desktop || !data.settings.onboarded}
                  onClick={() => void run("resume_tracking")}
                >
                  <Play size={12} />
                  Resume Tracking
                </button>
              )}
              {pauseMenu && (
                <div className="pause-menu">
                  {[15, 30, 60, null].map((m) => (
                    <button
                      key={String(m)}
                      onClick={() => {
                        setPauseMenu(false);
                        void run("pause_tracking", { minutes: m });
                      }}
                    >
                      {m === null
                        ? "Until resumed"
                        : `For ${m === 60 ? "1 hour" : `${m} minutes`}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </footer>
        </div>
      </main>
      {notice && (
        <div className="toast" role="status">
          <Check size={18} />
          <span>{notice}</span>
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {loaded && desktop && !data.settings.onboarded && !error && (
        <Onboarding
          settings={data.settings}
          onStart={async (settings) => {
            await run("save_settings", { settings });
          }}
        />
      )}
      {palette && (
        <div className="modal-backdrop" onMouseDown={() => setPalette(false)}>
          <section
            className="palette panel"
            role="dialog"
            aria-modal="true"
            aria-label="Quick actions"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="panel-heading">
              <h2>Quick actions</h2>
              <kbd>Esc</kbd>
            </div>
            {nav.map(({ name, icon: Icon }) => (
              <button
                autoFocus={name === "Dashboard"}
                key={name}
                onClick={() => {
                  setPage(name);
                  setPalette(false);
                }}
              >
                <Icon size={17} />
                Open {name}
                <ChevronRight size={15} />
              </button>
            ))}
            <button
              onClick={() => {
                void run(
                  tracking ? "pause_tracking" : "resume_tracking",
                  tracking ? { minutes: null } : undefined,
                );
                setPalette(false);
              }}
            >
              {tracking ? <Pause size={16} /> : <Play size={16} />}{" "}
              {tracking ? "Pause" : "Resume"} tracking
            </button>
          </section>
        </div>
      )}
      {selectedApp && (
        <Modal
          title={
            data.apps.find((a) => a.process === selectedApp)?.name ??
            selectedApp
          }
          onClose={() => setSelectedApp(null)}
        >
          <AppDetail data={data} process={selectedApp} />
        </Modal>
      )}
      {selectedFocus && (
        <Modal
          title={selectedFocus.name}
          onClose={() => setSelectedFocus(null)}
        >
          <div className="row between">
            <span className="tag">{selectedFocus.status}</span>
            <span className="muted">
              Planned {duration(selectedFocus.planned)}
            </span>
          </div>
          {selectedFocus.goal && <p>{selectedFocus.goal}</p>}
          <FocusSummary
            focus={selectedFocus}
            rows={focusRows}
            apps={data.apps}
          />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const result = await run("reflect", {
                id: selectedFocus.id,
                status: outcome,
                notes,
              });
              if (result !== undefined) {
                setNotice("Reflection saved.");
                setSelectedFocus(null);
              }
            }}
          >
            <label>Did you accomplish your goal?</label>
            <div className="outcomes">
              {[
                ["yes", "Yes"],
                ["partially", "Partially"],
                ["no", "No"],
              ].map(([v, l]) => (
                <button
                  className={outcome === v ? "selected" : ""}
                  type="button"
                  key={v}
                  onClick={() => setOutcome(v)}
                >
                  {l}
                </button>
              ))}
            </div>
            <label>
              Optional note
              <textarea
                placeholder="What moved forward?"
                maxLength={10000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <button className="primary" disabled={!outcome}>
              Save reflection
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="panel modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="panel-heading">
          <h2>{title}</h2>
          <button
            autoFocus
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
function Analytics({
  data,
  rows,
  start,
  end,
  onApp,
}: {
  data: Snapshot;
  rows: Slice[];
  start: number;
  end: number;
  onApp: (p: string) => void;
}) {
  const s = summarize(rows, data.apps),
    days = daily(rows, data.apps, start, end),
    max = Math.max(1, ...days.map((d) => d.active));
  const sessions = data.focuses.filter(
    (f) => f.start >= start && f.start < end && f.status !== "running",
  );
  const average = sessions.length
    ? sessions.reduce((n, f) => n + f.elapsed, 0) / sessions.length
    : 0;
  const longest = Math.max(0, ...sessions.map((f) => f.elapsed));
  const productiveDay = [...days].sort((a, b) => b.focused - a.focused)[0];
  const previous = summarize(
    clip(data.slices, addDays(start, -days.length), start),
    data.apps,
  );
  const trend =
    previous.focused > 0 ? (s.focused / previous.focused - 1) * 100 : null;
  return (
    <>
      <Stats rows={rows} apps={data.apps} />
      <section className="panel">
        <div className="panel-heading">
          <h2>Time, day by day</h2>
          <div className="legend">
            <span>
              <i style={{ background: "var(--accent)" }} />
              Focused
            </span>
            <span>
              <i style={{ background: "var(--chart-secondary)" }} />
              Other active
            </span>
          </div>
        </div>
        {s.active ? (
          <div className="daily-chart">
            {days.map((d) => (
              <div
                className="day-column"
                key={d.day}
                title={`${new Date(d.day).toLocaleDateString()}: ${duration(d.active)} active, ${duration(d.focused)} focused`}
              >
                <div className="day-bar-area">
                  <div
                    className="day-bar"
                    style={{ height: `${(d.active / max) * 100}%` }}
                  >
                    <div
                      style={{
                        height: `${d.active ? (d.focused / d.active) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
                <span>
                  {new Date(d.day).toLocaleDateString([], {
                    month: days.length > 7 ? "numeric" : undefined,
                    day: days.length > 7 ? "numeric" : undefined,
                    weekday: days.length <= 7 ? "short" : undefined,
                  })}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title="Patterns take a little time."
            text="Your daily chart will grow from real tracked activity."
          />
        )}
      </section>
      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-heading">
            <h2>Most-used applications</h2>
          </div>
          <Usage rows={rows} apps={data.apps} onApp={onApp} />
        </section>
        <section className="panel">
          <h2>By category</h2>
          {Object.keys(s.categories).length ? (
            Object.entries(s.categories)
              .sort((a, b) => b[1] - a[1])
              .map(([cat, ms], i) => (
                <div className="category-row" key={cat}>
                  <div className="row between">
                    <span>
                      <i
                        className="color-dot"
                        style={{ background: colors[i % colors.length] }}
                      />
                      {cat}
                    </span>
                    <strong>{duration(ms)}</strong>
                  </div>
                  <div className="progress">
                    <i
                      style={{
                        width: `${s.active ? (ms / s.active) * 100 : 0}%`,
                        background: colors[i % colors.length],
                      }}
                    />
                  </div>
                </div>
              ))
          ) : (
            <Empty
              title="No categories yet."
              text="Classify your applications in Apps."
            />
          )}
        </section>
      </div>
      <section className="panel">
        <h2>In perspective</h2>
        <div className="summary-grid">
          <div>
            <span>Average daily active time</span>
            <strong>{duration(s.active / days.length)}</strong>
          </div>
          <div>
            <span>App switches</span>
            <strong>{s.switches}</strong>
          </div>
          <div>
            <span>Average focus session</span>
            <strong>{duration(average)}</strong>
          </div>
          <div>
            <span>Longest focus session</span>
            <strong>{duration(longest)}</strong>
          </div>
        </div>
        <p className="footnote muted">
          Session averages include ended sessions started in this range. Daily
          averages include days with no recorded activity.
        </p>
        {productiveDay?.focused > 0 ? (
          <p className="insight">
            <Sun size={18} />
            {new Date(productiveDay.day).toLocaleDateString([], {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}{" "}
            had the most focused time in this range:{" "}
            {duration(productiveDay.focused)}.
          </p>
        ) : (
          <p className="muted">
            Complete a focus session to start seeing focus insights.
          </p>
        )}
        {trend !== null &&
          addDays(start, -days.length) >= addDays(dayStart(), -29) && (
            <p className="insight">
              <ChartNoAxesCombined size={18} />
              {Math.abs(trend).toFixed(0)}% {trend >= 0 ? "more" : "less"}{" "}
              focused time than the preceding {days.length} days. Comparison
              uses recorded activity only.
            </p>
          )}
      </section>
    </>
  );
}
function AppDetail({ data, process }: { data: Snapshot; process: string }) {
  const today = dayStart(),
    day = new Date().getDay(),
    week = addDays(today, -((day + 6) % 7)),
    lastWeek = addDays(week, -7),
    rows = data.slices.filter((s) => s.process === process && !s.idle),
    sum = (a: number, b: number) =>
      clip(rows, a, b).reduce((n, r) => n + r.end - r.start, 0),
    sessions = merge(rows),
    todayRows = clip(rows, today, addDays(today, 1)),
    allToday = summarize(
      clip(data.slices, today, addDays(today, 1)),
      data.apps,
    ).active;
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const start = new Date(today);
    start.setHours(hour);
    const end = new Date(today);
    end.setHours(hour + 1);
    return { hour, ms: sum(start.getTime(), end.getTime()) };
  });
  const max = Math.max(1, ...hours.map((h) => h.ms));
  return (
    <>
      <div className="summary-grid">
        {[
          ["Today", duration(sum(today, addDays(today, 1)))],
          ["This week", duration(sum(week, addDays(today, 1)))],
          ["Last week", duration(sum(lastWeek, week))],
          [
            "Share of today",
            `${allToday ? ((sum(today, addDays(today, 1)) / allToday) * 100).toFixed(1) : 0}%`,
          ],
          [
            "Average interval",
            duration(
              sessions.length
                ? sessions.reduce((n, r) => n + r.end - r.start, 0) /
                    sessions.length
                : 0,
            ),
          ],
          [
            "Longest interval",
            duration(Math.max(0, ...sessions.map((r) => r.end - r.start))),
          ],
        ].map(([l, v]) => (
          <div key={l}>
            <span>{l}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <h3>Usage by hour today</h3>
      <div className="hour-chart">
        {hours.map(({ hour, ms }) => (
          <div key={hour} title={`${hour}:00 — ${duration(ms)}`}>
            <i style={{ height: `${(ms / max) * 100}%` }} />
            <small>{hour % 4 === 0 ? hour : ""}</small>
          </div>
        ))}
      </div>
      <h3>Usage by day · last 7 days</h3>
      {daily(rows, data.apps, addDays(today, -6), addDays(today, 1)).map(
        (d) => (
          <div className="detail-day" key={d.day}>
            <span>
              {new Date(d.day).toLocaleDateString([], {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
            </span>
            <strong>{duration(d.active)}</strong>
          </div>
        ),
      )}
      <h3>Recent intervals</h3>
      <Timeline rows={rows} apps={data.apps} limit={15} />
      <p className="footnote muted">
        Interval statistics cover the loaded history (at least the last 30
        days). Gaps interrupt an interval.
      </p>
    </>
  );
}
