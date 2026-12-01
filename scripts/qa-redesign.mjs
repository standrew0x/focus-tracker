import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const out = "test-results/redesign";
await fs.mkdir(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewport({ width: 1280, height: 850 });
// Synthetic data lives only in this browser test. No production/demo data path is added.
await page.evaluateOnNewDocument(() => {
  window.isTauri = true;
  const day = new Date().setHours(0, 0, 0, 0),
    now = Date.now(),
    minute = 60000;
  const apps = [
    ["premiere.exe", "Adobe Premiere Pro", "Productive", "productive"],
    ["chrome.exe", "Google Chrome", "Browsing", "neutral"],
    ["afterfx.exe", "After Effects", "Productive", "productive"],
    ["slack.exe", "Slack", "Communication", "neutral"],
    ["spotify.exe", "Spotify", "Entertainment", "distracting"],
  ].map(([process, name, category, rating]) => ({
    process,
    name,
    category,
    rating,
  }));
  const settings = {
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
  };
  const focuses = [
    "Edit the first cut",
    "Build the opening sequence",
    "Review the storyboard",
  ].map((name, i) => ({
    id: i + 1,
    name,
    goal: [
      "Finish the opening scene and export a review copy.",
      "Block out the first 30 seconds of animation.",
      "Choose the shots for the next edit.",
    ][i],
    start: day + (10 - i * 2) * 60 * minute,
    end: day + (11 - i * 2) * 60 * minute,
    planned: 45 * minute,
    elapsed: 45 * minute,
    paused: false,
    status: "complete",
    allowed: [],
    distracting: [],
    penalty: 0,
    goal_status: ["yes", "partially", ""][i],
    notes: "",
    grayscale: false,
  }));
  const slices = [];
  for (let d = 6; d >= 0; d--) {
    let cursor = day - d * 86400000;
    for (let i = 0; i < 5; i++) {
      const end = cursor + [75, 28, 55, 12, 8][i] * minute;
      slices.push({
        start: cursor,
        end,
        process: apps[i].process,
        title: null,
        idle: false,
        focus_id: i === 0 ? 1 : null,
        focus_kind: i === 0 || i === 2 ? "focused" : null,
      });
      cursor = end;
    }
    slices.push({
      start: cursor,
      end: cursor + 16 * minute,
      process: null,
      title: null,
      idle: true,
      focus_id: null,
      focus_kind: null,
    });
  }
  const data = {
    settings,
    apps,
    focuses,
    slices,
    running: null,
    current: { at: now, process: "premiere.exe", available: true, idle_ms: 0 },
    database: "Isolated browser UI fixture",
    error: null,
  };
  window.__qaData = data;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    transformCallback: () => 1,
    invoke: async (cmd, args = {}) => {
      if (cmd === "snapshot") return structuredClone(data);
      if (cmd.startsWith("plugin:event")) return 1;
      if (cmd === "save_settings") {
        Object.assign(data.settings, args.settings);
        return null;
      }
      if (cmd === "start_focus") {
        data.running = {
          ...focuses[0],
          ...args.input,
          id: 100,
          start: Date.now(),
          planned: args.input.minutes * minute,
          elapsed: 12 * minute,
          status: "running",
          paused: false,
        };
        return null;
      }
      if (cmd === "focus_action") {
        if (args.action === "end") {
          data.running.status = "ended";
          data.running.end = Date.now();
          data.focuses.unshift(data.running);
          data.running = null;
        } else data.running.paused = args.action === "pause";
        return null;
      }
      if (cmd === "set_focus_grayscale") {
        data.running.grayscale = args.enabled;
        return null;
      }
      if (cmd === "reflect") {
        Object.assign(
          data.focuses.find((f) => f.id === args.id),
          { goal_status: args.status, notes: args.notes },
        );
        return null;
      }
      if (cmd === "session_activity") return [];
      if (cmd === "save_app") {
        data.apps[data.apps.findIndex((a) => a.process === args.app.process)] =
          args.app;
        return null;
      }
      if (cmd === "pause_tracking") {
        data.settings.tracking_enabled = false;
        return null;
      }
      if (cmd === "resume_tracking") {
        data.settings.tracking_enabled = true;
        return null;
      }
      throw Error("Unexpected test command " + cmd);
    },
  };
});
const click = async (text) => {
  const buttons = await page.$$("button");
  for (const b of buttons)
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
  throw Error("Missing button " + text);
};
const nav = async (index) => {
  await page.locator(`nav button:nth-child(${index})`).click();
};
const shot = async (name) => {
  await new Promise((r) => setTimeout(r, 180));
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
};
const overflow = async () =>
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    "Page fits viewport",
  );
try {
  await page.goto("http://127.0.0.1:1421", { waitUntil: "networkidle0" });
  await page.waitForSelector(".usage-row");
  await shot("today-dark");
  await nav(2);
  await click("Use last sessionEdit the first cut");
  assert.equal(
    await page.$eval(".session-name-label input", (e) => e.value),
    "Edit the first cut",
  );
  await page
    .locator(".session-name-label input")
    .fill("Finish the opening sequence");
  await page
    .locator(".focus-setup textarea")
    .fill("Polish the first 30 seconds and export a review copy.");
  await click("60min");
  assert.equal(
    await page.$eval(".plan-duration strong", (e) => e.textContent),
    "60",
  );
  await shot("focus-setup");
  await page.locator('[aria-label="Custom duration in minutes"]').fill("0");
  assert.equal(
    await page.$eval(".focus-submit button", (e) => e.disabled),
    true,
  );
  await click("45min");
  await click("Start Focus");
  await page.waitForSelector(".countdown");
  await shot("focus-running");
  await click("Pause");
  assert.equal(
    await page.$eval(".live-status", (e) => e.textContent),
    "Session paused",
  );
  await click("Resume");
  await click("End session");
  await click("Keep focusing");
  assert.ok(await page.$(".countdown"));
  await click("End session");
  await click("End and review");
  await page.waitForSelector(".session-reflection");
  await click("Yes");
  await page
    .locator(".modal textarea")
    .fill("Opening sequence ready for review.");
  await shot("reflection");
  await click("Save outcome");
  await nav(3);
  await shot("review-sessions");
  await click("Time & apps");
  await shot("review-time");
  await click("Timeline");
  await shot("review-timeline");
  await click("Preferences");
  await click("Settings");
  await shot("settings-general");
  await page.select(".settings-fields select", "light");
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "light",
  );
  await click("Save preferences");
  await nav(1);
  await shot("today-light");
  await click("Settings");
  await click("Tracking & privacy");
  await shot("settings-privacy");
  await click("Data");
  await shot("settings-data");
  await click("General");
  await page.select(".settings-fields select", "dark");
  await click("Save preferences");
  await click("App classification");
  await page.locator('[aria-label="Search applications"]').fill("no-match-qz");
  assert.equal(
    await page.$eval(".empty h3", (e) => e.textContent),
    "No matching applications",
  );
  await page.locator('[aria-label="Search applications"]').fill("");
  await shot("app-classification");
  await page.keyboard.down("Control");
  await page.keyboard.press("k");
  await page.keyboard.up("Control");
  await page.waitForSelector(".palette");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".palette", { hidden: true });
  for (const width of [960, 390]) {
    await page.setViewport({ width, height: width === 960 ? 680 : 844 });
    for (const [i, name] of [
      [1, "today"],
      [2, "focus"],
      [3, "review"],
    ]) {
      await nav(i);
      await overflow();
      await shot(`${name}-${width}`);
    }
    await click("Settings");
    await overflow();
    await shot(`settings-${width}`);
  }
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "reduce" },
  ]);
  assert.equal(
    await page.$eval("button", (e) => getComputedStyle(e).transitionDuration),
    "0s",
  );
  assert.deepEqual(errors, []);
  await fs.writeFile(
    `${out}/browser-verification.json`,
    JSON.stringify(
      {
        passed: true,
        syntheticData: true,
        viewports: [1280, 960, 390],
        checks: [
          "navigation",
          "session reuse",
          "duration validation",
          "start/pause/resume/end confirmation",
          "reflection",
          "review tabs",
          "appearance preview/save",
          "settings groups",
          "search empty state",
          "keyboard palette",
          "reduced motion",
          "no page overflow",
          "no runtime errors",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS redesign browser interactions, populated screens, dark/light, 960/390 layouts and reduced motion",
  );
} finally {
  await browser.close();
}
