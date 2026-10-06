import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clip,
  merge,
  summarize,
  daily,
  focusScore,
  addDays,
  dayStart,
} from "./analytics";
import type { Slice, Application } from "./types";
const row = (start: number, end: number, process = "a"): Slice => ({
  start,
  end,
  process,
  title: null,
  idle: false,
  focus_id: null,
  focus_kind: null,
});
const apps: Application[] = [
  { process: "a", name: "A", category: "Productive", rating: "productive" },
  { process: "b", name: "B", category: "Entertainment", rating: "distracting" },
];
test("range clipping excludes end boundary and avoids double counting", () => {
  assert.deepEqual(clip([row(0, 100), row(100, 200)], 50, 100), [row(50, 100)]);
});
test("local midnight splits usage across calendar days", () => {
  const midnight = dayStart(new Date(2026, 8, 12));
  const result = daily(
    [row(midnight - 1000, midnight + 2000)],
    apps,
    addDays(midnight, -1),
    addDays(midnight, 1),
  );
  assert.equal(result[0].active, 1000);
  assert.equal(result[1].active, 2000);
});
test("checkpoints and title changes do not inflate app switches", () => {
  const rows = [
    row(0, 100),
    row(100, 200),
    { ...row(200, 300), title: "Changed" },
    row(300, 400, "b"),
  ];
  assert.equal(summarize(rows, apps).switches, 1);
  assert.equal(merge(rows).length, 3);
});
test("gaps and idle interrupt switching streaks", () => {
  assert.equal(summarize([row(0, 100), row(200, 300, "b")], apps).switches, 0);
  assert.equal(
    summarize(
      [
        row(0, 100),
        { ...row(100, 200), idle: true, process: null },
        row(200, 300, "b"),
      ],
      apps,
    ).switches,
    0,
  );
});
test("only focus-session productive time is focused", () => {
  const stats = summarize(
    [
      row(0, 100),
      { ...row(100, 200), focus_id: 1, focus_kind: "focused" },
      row(200, 300, "b"),
    ],
    apps,
  );
  assert.equal(stats.active, 300);
  assert.equal(stats.focused, 100);
  assert.equal(stats.distracted, 100);
  assert.ok(Math.abs(stats.usage[0].percent - (200 / 300) * 100) < 0.000001);
});
test("score handles zero and caps penalty", () => {
  assert.equal(focusScore(87, 100, 0, 0), 87);
  assert.equal(focusScore(100, 100, 100, 2), 80);
  assert.equal(focusScore(0, 0, 0, 0), 0);
});
test("calendar bucketing conserves total even with DST", () => {
  const start = new Date(2026, 2, 7).getTime();
  const end = addDays(start, 3);
  const result = daily([row(start, end)], apps, start, end);
  assert.equal(result.length, 3);
  assert.equal(
    result.reduce((n, d) => n + d.active, 0),
    end - start,
  );
});
