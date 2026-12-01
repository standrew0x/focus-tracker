import puppeteer from "puppeteer-core";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const pid = Number(process.argv[2]);
assert.ok(Number.isInteger(pid) && pid > 0);
const browser = await puppeteer.connect({
  browserURL: "http://127.0.0.1:9223",
  defaultViewport: null,
});
const page = (await browser.pages()).find(
  (p) => p.url() === "http://tauri.localhost/",
);
assert.ok(page);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const invoke = (cmd, args = {}) =>
  page.evaluate(
    (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args),
    cmd,
    args,
  );
const snapshot = () =>
  invoke("snapshot", {
    start: Date.now() - 86400000,
    end: Date.now() + 86400000,
  });
const native = (action) =>
  JSON.parse(
    execFileSync("python", ["scripts/native-window.py", String(pid), action], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    }),
  );
const click = async (text) => {
  for (const b of await page.$$("button"))
    if (
      await b.evaluate(
        (el, t) =>
          el.textContent.trim() === t && el.getBoundingClientRect().height > 0,
        text,
      )
    ) {
      await b.click();
      return;
    }
  throw Error("Button not found " + text);
};
const initial = await snapshot();
assert.ok(
  initial.database
    .replaceAll("\\", "/")
    .includes("/test-results/navigation-outcomes/redesign-profile/"),
);
try {
  assert.equal(initial.settings.startup_enabled, false);
  await invoke("resume_tracking");
  await page.locator("nav button:nth-child(2)").click();
  await page
    .locator(".session-name-label input")
    .fill("Desktop redesign check");
  await page.locator('[aria-label="Custom duration in minutes"]').fill("3");
  await page.waitForFunction(
    () => !document.querySelector(".focus-submit button")?.disabled,
  );
  await click("Start Focus");
  await page.waitForSelector(".countdown");
  await click("End session");
  await click("Keep focusing");
  assert.ok((await snapshot()).running);
  const closed = native("close");
  assert.equal(closed.visible, false);
  assert.equal(closed.responsive, true);
  await new Promise((r) => setTimeout(r, 1400));
  const mini = (await browser.pages()).find((p) => p.url().includes("#mini"));
  assert.ok(mini);
  const miniVisible = await mini.evaluate(() =>
    window.__TAURI_INTERNALS__.invoke("plugin:window|is_visible", {
      label: "mini",
    }),
  );
  assert.equal(miniVisible, true);
  await invoke("open_focus");
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(native("status").visible, true);
  assert.equal(
    await mini.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke("plugin:window|is_visible", {
        label: "mini",
      }),
    ),
    false,
  );
  await click("End session");
  await click("End and review");
  await page.waitForSelector(".session-reflection");
  await click("Partially");
  await page
    .locator(".modal textarea")
    .fill("Verified native close, mini timer and end confirmation.");
  await click("Save outcome");
  assert.equal((await snapshot()).running, null);
  await invoke("pause_tracking", { minutes: null });
  const final = await snapshot();
  assert.equal(final.settings.startup_enabled, false);
  assert.deepEqual(errors, []);
  await fs.writeFile(
    "test-results/redesign/native-interactions.json",
    JSON.stringify(
      {
        passed: true,
        checkedAt: new Date().toISOString(),
        checks: [
          "cancel ending preserves active session",
          "native X hides window",
          "mini timer appears",
          "restore hides mini timer",
          "end and review",
          "saved reflection",
          "startup remains off",
          "final tracking paused",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS isolated native end confirmation, close, mini timer, restore and reflection",
  );
} finally {
  browser.disconnect();
}
