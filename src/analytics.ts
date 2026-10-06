import type { Application, Slice } from "./types";
export const duration = (ms: number) => {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min}m` : `${Math.floor(min / 60)}h ${min % 60}m`;
};
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
};
export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dayStart = (d = new Date()) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const addDays = (ms: number, n: number) => {
  const d = new Date(ms);
  d.setDate(d.getDate() + n);
  return d.getTime();
};
export const time = (n: number) =>
  new Date(n).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export function clip(rows: Slice[], start: number, end: number): Slice[] {
  return rows
    .filter((r) => r.end > start && r.start < end)
    .map((r) => ({
      ...r,
      start: Math.max(r.start, start),
      end: Math.min(r.end, end),
    }));
}
export function merge(rows: Slice[]): Slice[] {
  const result: Slice[] = [];
  for (const r of rows) {
    const last = result.at(-1);
    if (
      last &&
      last.end === r.start &&
      last.process === r.process &&
      last.idle === r.idle &&
      last.title === r.title &&
      last.focus_id === r.focus_id &&
      last.focus_kind === r.focus_kind
    )
      last.end = r.end;
    else result.push({ ...r });
  }
  return result;
}
export function summarize(rows: Slice[], apps: Application[]) {
  const map = new Map(apps.map((a) => [a.process, a]));
  const byApp: Record<string, number> = {};
  const categories: Record<string, number> = {};
  let active = 0,
    idle = 0,
    focused = 0,
    distracted = 0,
    switches = 0,
    neutral = 0;
  let prev: Slice | undefined;
  for (const r of rows) {
    const ms = r.end - r.start;
    if (r.idle) idle += ms;
    else {
      active += ms;
      const a = map.get(r.process ?? "");
      const p = r.process ?? "unknown-process";
      byApp[p] = (byApp[p] ?? 0) + ms;
      const category = a?.category ?? "Uncategorized";
      categories[category] = (categories[category] ?? 0) + ms;
      if (r.focus_kind === "focused") focused += ms;
      if (
        r.focus_kind === "distracting" ||
        (r.focus_kind === null && a?.rating === "distracting")
      )
        distracted += ms;
      if (r.focus_kind === "neutral") neutral += ms;
      if (
        prev &&
        !prev.idle &&
        prev.end === r.start &&
        prev.process !== r.process
      )
        switches++;
    }
    prev = r;
  }
  const usage = Object.entries(byApp)
    .map(([process, ms]) => ({
      process,
      ms,
      name: map.get(process)?.name ?? process,
      rating: map.get(process)?.rating ?? "neutral",
      category: map.get(process)?.category ?? "Uncategorized",
      percent: active ? (100 * ms) / active : 0,
    }))
    .sort((a, b) => b.ms - a.ms);
  return {
    active,
    idle,
    focused,
    distracted,
    neutral,
    switches,
    usage,
    categories,
    focusPercent: active ? (100 * focused) / active : 0,
  };
}
export function daily(
  rows: Slice[],
  apps: Application[],
  start: number,
  end: number,
) {
  const result = [];
  for (let d = dayStart(new Date(start)); d < end; d = addDays(d, 1)) {
    result.push({
      day: d,
      ...summarize(
        clip(rows, Math.max(start, d), Math.min(end, addDays(d, 1))),
        apps,
      ),
    });
  }
  return result;
}
export const focusScore = (
  focused: number,
  elapsed: number,
  switches: number,
  penalty: number,
) =>
  elapsed <= 0
    ? 0
    : Math.max(
        0,
        Math.min(
          100,
          (focused / elapsed) * 100 -
            Math.min(20, Math.max(0, switches - 10) * penalty),
        ),
      );
export function range(preset: string, from: string, to: string) {
  const today = dayStart();
  if (preset === "Yesterday") return [addDays(today, -1), today];
  if (preset === "Last 7 days") return [addDays(today, -6), addDays(today, 1)];
  if (preset === "Last 30 days")
    return [addDays(today, -29), addDays(today, 1)];
  if (preset === "Custom") {
    const s = new Date(`${from}T00:00:00`).getTime(),
      e = addDays(new Date(`${to}T00:00:00`).getTime(), 1);
    return [s, e];
  }
  return [today, addDays(today, 1)];
}
export function streaks(
  rows: Slice[],
  apps: Application[],
  target: number,
  now = Date.now(),
) {
  const days = daily(
    rows,
    apps,
    addDays(dayStart(new Date(now)), -29),
    addDays(dayStart(new Date(now)), 1),
  );
  let best = 0,
    run = 0;
  for (const d of days) {
    run = d.focused >= target ? run + 1 : 0;
    best = Math.max(best, run);
  }
  let i = days.length - 1;
  if (days[i]?.focused < target) i--;
  let current = 0;
  while (i >= 0 && days[i].focused >= target) {
    current++;
    i--;
  }
  return { current, best };
}
