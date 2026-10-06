import assert from "node:assert/strict";
import fs from "node:fs/promises";
import puppeteer from "puppeteer-core";

const browser = await puppeteer.connect({
  browserURL: "http://127.0.0.1:9224",
  defaultViewport: null,
});
const main = (await browser.pages()).find(
  (page) => page.url() === "http://tauri.localhost/",
);
assert.ok(main, "Isolated main window is available");
const errors = [];
main.on("pageerror", (error) => errors.push(String(error)));
const invoke = (page, command, args = {}) =>
  page.evaluate(
    (name, values) => window.__TAURI_INTERNALS__.invoke(name, values),
    command,
    args,
  );
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const visible = (page, label) =>
  invoke(page, "plugin:window|is_visible", { label });

await invoke(main, "save_settings", {
  settings: {
    onboarded: true,
    tracking_enabled: true,
    pause_until: null,
    idle_threshold: 300000,
    daily_focus_target: 14400000,
    detailed: false,
    startup_enabled: false,
    notifications: false,
    switch_penalty: 0,
    appearance: "dark",
    grayscale_during_focus: false,
  },
});
await invoke(main, "start_focus", {
  input: {
    name: "Mini timer verification",
    goal: "",
    minutes: 3,
    allowed: [],
    distracting: [],
    grayscale: false,
  },
});
await invoke(main, "plugin:window|minimize", { label: "main" });
let mini;
for (let attempt = 0; attempt < 30; attempt += 1) {
  mini = (await browser.pages()).find((page) => page.url().includes("#mini"));
  if (mini && (await mini.$(".mini-clock"))) break;
  await wait(500);
}
assert.ok(mini, "Mini window appeared after minimizing");
mini.on("pageerror", (error) => errors.push(String(error)));
await mini.waitForFunction(
  () => document.querySelector(".mini-clock")?.textContent !== "--:--",
);
const first = await mini.$eval(".mini-clock", (element) => element.textContent);
await wait(2500);
const second = await mini.$eval(".mini-clock", (element) => element.textContent);
assert.notEqual(first, second, "Mini timer advances with the focus session");
assert.ok(await visible(mini, "mini"), "Mini window is visible");
await mini.screenshot({ path: "test-results/mini-timer.png" });
await invoke(mini, "plugin:window|start_dragging", { label: "mini" });

await mini.click(".mini-open");
await wait(1200);
assert.equal(await visible(main, "main"), true, "Main window is restored");
assert.equal(await visible(mini, "mini"), false, "Mini timer hides on restore");

await invoke(main, "plugin:window|minimize", { label: "main" });
await wait(1500);
assert.equal(await visible(mini, "mini"), true, "Mini timer reappears");
await invoke(mini, "focus_action", { action: "end" });
await wait(1500);
assert.equal(await visible(mini, "mini"), false, "Mini timer hides when focus ends");
assert.equal(await invoke(mini, "mini_timer"), null);
await invoke(mini, "pause_tracking", { minutes: null });
assert.deepEqual(errors, [], "No webview errors");

const result = {
  checkedAt: new Date().toISOString(),
  first,
  second,
  nativeDragCommandAllowed: true,
  minimizedMiniVisible: true,
  restoreHidMini: true,
  sessionEndHidMini: true,
  uiErrors: errors,
};
await fs.writeFile(
  "test-results/mini-timer-verification.json",
  JSON.stringify(result, null, 2),
);
console.log(result);
browser.disconnect();
