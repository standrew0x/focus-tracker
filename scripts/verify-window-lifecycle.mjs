import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer-core";

const [pidText, executable, profile] = process.argv.slice(2);
const pid = Number(pidText);
assert.ok(Number.isInteger(pid) && pid > 0 && executable && profile);
const output = path.resolve("test-results/window-close");
const browser = await puppeteer.connect({
  browserURL: "http://127.0.0.1:9225",
  defaultViewport: null,
});
const main = (await browser.pages()).find(
  (page) => page.url() === "http://tauri.localhost/",
);
assert.ok(main, "Packaged test app is available without a dev server");
const errors = [];
main.on("pageerror", (error) => errors.push(String(error)));
const invoke = (command, args = {}) =>
  main.evaluate(
    (command, args) => window.__TAURI_INTERNALS__.invoke(command, args),
    command,
    args,
  );
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const native = (action) =>
  JSON.parse(
    execFileSync("python", ["scripts/native-window.py", String(pid), action], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    }),
  );
async function until(check, description) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await check()) return;
    await wait(200);
  }
  assert.fail(description);
}
async function relaunch() {
  // Use the Windows shell launch path, matching opening the app from Explorer.
  const quote = (value) => `'${value.replaceAll("'", "''")}'`;
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference='Stop'; $duplicate=Start-Process -FilePath ${quote(executable)} -ArgumentList @('--data-dir',${quote(`"${profile}"`)}) -WindowStyle Hidden -PassThru; if(-not $duplicate.WaitForExit(5000)){throw 'Second instance did not exit'}; if($duplicate.ExitCode -ne 0){throw 'Second instance failed'}`,
    ],
    { windowsHide: true, stdio: "pipe", timeout: 10000 },
  );
  await until(
    () => native("status").visible,
    "Relaunch restores the resident window",
  );
}
try {
  const initial = await invoke("snapshot", {
    start: Date.now() - 86400000,
    end: Date.now() + 86400000,
  });
  assert.ok(
    initial.database
      .replaceAll("\\", "/")
      .includes("/test-results/window-close/"),
    "Only use an isolated regression profile",
  );
  await invoke("save_settings", {
    settings: {
      ...initial.settings,
      onboarded: true,
      tracking_enabled: true,
      startup_enabled: false,
      notifications: false,
      detailed: false,
      grayscale_during_focus: false,
    },
  });
  await main.waitForFunction(
    () =>
      document.querySelector(".brand-mark")?.complete &&
      document.querySelector(".brand-mark")?.naturalWidth > 0,
  );
  const cycles = [];
  for (const action of ["close", "system-close", "close"]) {
    const closed = native(action);
    assert.equal(closed.visible, false, `${action} hides the native window`);
    assert.equal(closed.responsive, true);
    await relaunch();
    const restored = native("status");
    assert.equal(restored.visible, true);
    assert.equal(restored.responsive, true);
    cycles.push({
      action,
      hidden: !closed.visible,
      reopened: restored.visible,
    });
  }
  console.log("PASS repeated close, executable relaunch, and system close");
  await invoke("start_focus", {
    input: {
      name: "Close and reopen regression",
      goal: "Verify the window can always be closed after relaunch.",
      minutes: 3,
      allowed: [],
      distracting: [],
      grayscale: false,
    },
  });
  assert.equal(native("close").visible, false);
  let mini;
  await until(async () => {
    mini = (await browser.pages()).find((page) => page.url().endsWith("#mini"));
    return (
      mini &&
      (await mini.evaluate(() =>
        window.__TAURI_INTERNALS__.invoke("plugin:window|is_visible", {
          label: "mini",
        }),
      ))
    );
  }, "Active session shows the mini timer after close");
  await relaunch();
  await until(
    () =>
      mini
        .evaluate(() =>
          window.__TAURI_INTERNALS__.invoke("plugin:window|is_visible", {
            label: "mini",
          }),
        )
        .then((visible) => !visible),
    "Reopening hides the mini timer",
  );
  assert.equal(native("system-close").visible, false);
  await until(
    () =>
      mini.evaluate(() =>
        window.__TAURI_INTERNALS__.invoke("plugin:window|is_visible", {
          label: "mini",
        }),
      ),
    "The timer reappears after the next close",
  );
  await invoke("open_focus");
  await until(
    () => native("status").visible,
    "Mini timer open action restores main window",
  );
  await invoke("focus_action", { action: "end" });
  await invoke("pause_tracking", { minutes: null });
  await main.keyboard.press("Escape");
  await main.screenshot({
    path: path.join(output, "orbit-brand.png"),
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  const report = {
    checkedAt: new Date().toISOString(),
    cycles,
    closeDuringFocus: true,
    miniHidesOnReopen: true,
    closeAfterReopenDuringFocus: true,
    selectedBrandLoaded: true,
    uiErrors: errors,
  };
  await fs.writeFile(
    path.join(output, "verification.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(
    "PASS active-session close/reopen, mini timer, Orbit logo, and runtime checks",
  );
} finally {
  browser.disconnect();
}
