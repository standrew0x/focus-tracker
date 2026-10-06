import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const browser = await puppeteer.connect({
  browserURL: "http://127.0.0.1:9224",
  defaultViewport: null,
});
const page = (await browser.pages()).find(
  (candidate) =>
    candidate.url().includes("tauri.localhost") &&
    !candidate.url().includes("#reminder"),
);
assert.ok(page, "Stress-test app webview is available");
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));

const now = Date.now();
const bounds = { start: now - 7 * 86_400_000, end: now + 86_400_000 };
const invoke = (command, args = {}) =>
  page.evaluate(
    (name, values) => window.__TAURI_INTERNALS__.invoke(name, values),
    command,
    args,
  );

await invoke("save_settings", {
  settings: {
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
  },
});

await page.evaluate(() => {
  window.__stressFrames = 0;
  window.__stressLastFrame = performance.now();
  const count = (time) => {
    window.__stressFrames += 1;
    window.__stressLastFrame = time;
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
});

const started = performance.now();
const workers = Array.from({ length: 6 }, async () => {
  for (let iteration = 0; iteration < 20; iteration += 1) {
    const snapshot = await invoke("snapshot", bounds);
    assert.ok(snapshot.slices.length <= 500, "Checkpoint rows are collapsed");
  }
});
const stateChanges = (async () => {
  for (let iteration = 0; iteration < 12; iteration += 1) {
    await invoke("pause_tracking", { minutes: null });
    await invoke("resume_tracking");
  }
})();
await Promise.all([...workers, stateChanges]);
const elapsed = performance.now() - started;
const ui = await page.evaluate(() => ({
  frames: window.__stressFrames,
  lastFrameAge: performance.now() - window.__stressLastFrame,
  title: document.title,
  page: document.querySelector("h1")?.textContent,
}));
assert.equal(ui.title, "Focus Tracker");
assert.ok(ui.frames > 10, "The webview kept painting during contention");
assert.ok(ui.lastFrameAge < 2_000, "The native UI event loop is responsive");
assert.deepEqual(errors, []);
await invoke("pause_tracking", { minutes: null });
const result = {
  checkedAt: new Date().toISOString(),
  snapshotRequests: 120,
  trackingStateChanges: 24,
  elapsedMs: Math.round(elapsed),
  animationFrames: ui.frames,
  lastFrameAgeMs: Math.round(ui.lastFrameAge),
  uiErrors: errors,
};
await fs.writeFile(
  "test-results/hang-stress-verification.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
browser.disconnect();
