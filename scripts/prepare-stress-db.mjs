import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const directory = path.resolve("test-results/hang-stress-data");
fs.mkdirSync(directory, { recursive: true });
const databasePath = path.join(directory, "activity.sqlite");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    fs.unlinkSync(databasePath + suffix);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const db = new DatabaseSync(databasePath);
db.exec(fs.readFileSync("src-tauri/migrations/001_initial.sql", "utf8"));
db.exec("PRAGMA user_version=1");
const settings = {
  onboarded: true,
  tracking_enabled: true,
  pause_until: null,
  idle_threshold: 300_000,
  daily_focus_target: 14_400_000,
  detailed: false,
  startup_enabled: false,
  notifications: false,
  switch_penalty: 0,
  appearance: "dark",
};
db.prepare("INSERT INTO user_settings VALUES(1, ?)").run(
  JSON.stringify(settings),
);
db.prepare("INSERT INTO applications VALUES(?, ?, ?, ?, ?)").run(
  "afterfx.exe",
  "Adobe After Effects",
  "Productive",
  "productive",
  Date.now(),
);
const insert = db.prepare(
  "INSERT INTO activity_sessions(started_at, ended_at, process, window_title, idle, focus_id, focus_kind) VALUES(?, ?, 'afterfx.exe', NULL, 0, NULL, NULL)",
);
const end = Date.now() - 60_000;
db.exec("BEGIN IMMEDIATE");
for (let index = 100_000; index > 0; index -= 1) {
  const start = end - index * 1_000;
  insert.run(start, start + 1_000);
}
db.exec("COMMIT");
console.log(JSON.stringify({ databasePath, rows: 100_000 }));
db.close();
