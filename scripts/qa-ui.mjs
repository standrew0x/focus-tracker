import puppeteer from "puppeteer-core";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const native = process.argv.includes("--desktop");
await fs.mkdir("test-results", { recursive: true });
const browser = native
  ? await puppeteer.connect({
      browserURL: "http://127.0.0.1:9223",
      defaultViewport: null,
    })
  : await puppeteer.launch({
      executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
      headless: true,
      args: ["--disable-gpu"],
    });
const page = native
  ? (await browser.pages()).find(
      (p) =>
        p.url().includes("tauri.localhost") ||
        p.url().includes("localhost:1421"),
    )
  : await browser.newPage();
assert.ok(page, "Application webview is available");
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
if (!native) {
  await page.setViewport({ width: 1280, height: 850 });
  await page.goto("http://127.0.0.1:1421", { waitUntil: "networkidle0" });
}
await page.waitForSelector("h1");
const click = async (text) => {
  const buttons = await page.$$("button");
  for (const b of buttons) {
    if ((await b.evaluate((el) => el.textContent.trim())) === text) {
      await b.click();
      await new Promise((r) => setTimeout(r, 200));
      return;
    }
  }
  throw Error(`Button not found: ${text}`);
};
const nativeCall = (cmd, args = {}) =>
  page.evaluate(
    (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args),
    cmd,
    args,
  );
const bounds = () => ({
  start: Date.now() - 29 * 86400000,
  end: Date.now() + 86400000,
});
if (native) {
  const initial = await nativeCall("snapshot", bounds());
  assert.equal(initial.settings.onboarded, false, "Uses fresh test database");
  for (let i = 0; i < 4; i++) await click("Continue");
  await click("Start Tracking");
  await page.waitForFunction(() => !document.querySelector(".onboarding"));
  await new Promise((r) => setTimeout(r, 3200));
  const recorded = await nativeCall("snapshot", bounds());
  assert.equal(recorded.settings.detailed, false);
  assert.equal(recorded.settings.startup_enabled, false);
  assert.ok(
    recorded.slices.length > 0,
    "Real Windows activity reached SQLite service",
  );
  assert.ok(
    recorded.slices.every((s) => s.title === null),
    "Basic privacy saves no titles",
  );
  await nativeCall("pause_tracking", { minutes: null });
  const paused = await nativeCall("snapshot", bounds());
  await new Promise((r) => setTimeout(r, 2300));
  const later = await nativeCall("snapshot", bounds());
  assert.deepEqual(
    later.slices,
    paused.slices,
    "Paused tracking stores no new activity",
  );
  assert.equal(later.current, null);
  await nativeCall("resume_tracking");
  console.log(
    "PASS onboarding, native foreground data, basic privacy, pause/resume",
  );
}
for (const name of [
  "Dashboard",
  "Activity",
  "Focus",
  "Analytics",
  "Apps",
  "Settings",
]) {
  const navIndex=["Dashboard","Activity","Focus","Analytics","Apps","Settings"].indexOf(name)+1;
  await page.locator(`nav button:nth-child(${navIndex})`).click();
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(await page.$("h1"));
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  assert.equal(overflow, false, `${name} has no horizontal overflow`);
  await page.screenshot({
    path: `test-results/${native ? "desktop" : "preview"}-${name.toLowerCase()}.png`,
    fullPage: true,
  });
}
await page.keyboard.down("Control");
await page.keyboard.press("k");
await page.keyboard.up("Control");
await page.waitForSelector(".palette");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector(".palette"));
if (native) {
  await page.locator("nav button:nth-child(3)").click();
  await page
    .locator('input[placeholder="Edit Pinecone video"]')
    .fill("Native verification");
  await page
    .locator("textarea")
    .fill("Verify focus timing, pause, completion, and reflection.");
  await page
    .locator('input[aria-label="Custom duration in minutes"]')
    .fill("1");
  await click("Start Focus");
  await page.waitForSelector(".countdown");
  await new Promise((r) => setTimeout(r, 2200));
  const first = await nativeCall("snapshot", bounds());
  assert.ok(first.running);
  assert.ok(first.running.elapsed > 0);
  await click("Pause");
  const paused = await nativeCall("snapshot", bounds());
  await new Promise((r) => setTimeout(r, 2200));
  const pausedAgain = await nativeCall("snapshot", bounds());
  assert.equal(pausedAgain.running.elapsed, paused.running.elapsed);
  await click("Resume");
  console.log(
    "PASS native focus start and paused timer; waiting for 1-minute completion",
  );
  await page.waitForSelector(".summary-score", { timeout: 85000 });
  const done = await nativeCall("snapshot", bounds());
  const focus = done.focuses.find((f) => f.id === first.running.id);
  assert.equal(focus.status, "complete");
  assert.equal(focus.elapsed, 60000);
  assert.equal(done.running, null);
  const slices = await nativeCall("session_activity", { id: focus.id });
  assert.equal(
    slices.reduce((sum, s) => sum + s.end - s.start, 0),
    60000,
    "Session allocations exactly match planned observed time",
  );
  await page.screenshot({
    path: "test-results/desktop-completed-session.png",
    fullPage: true,
  });
  await click("Yes");
  await page.locator(".modal textarea").fill("Native flow verified.");
  await click("Save reflection");
  const reflected = await nativeCall("snapshot", bounds());
  assert.equal(
    reflected.focuses.find((f) => f.id === focus.id).goal_status,
    "yes",
  );
  await nativeCall("pause_tracking", { minutes: null });
  await fs.writeFile(
    "test-results/native-verification.json",
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        sessionId: focus.id,
        elapsed: focus.elapsed,
        allocatedMs: slices.reduce((n, s) => n + s.end - s.start, 0),
        titleCount: slices.filter((s) => s.title).length,
        uiErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS completion, allocation, reflection and final tracking pause",
  );
}
assert.deepEqual(errors, [], "No JavaScript runtime errors");
console.log(
  `PASS ${native ? "native" : "preview"} six-page navigation, layout, keyboard palette and runtime checks`,
);
if (native) browser.disconnect();
else await browser.close();
