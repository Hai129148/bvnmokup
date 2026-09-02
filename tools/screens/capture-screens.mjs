/**
 * Capture every interface, per persona, from the running mockup.
 *
 * Writes PNGs plus an index into `audit-screens-inuse/`.
 *
 *   node tools/screens/capture-screens.mjs
 *   node tools/screens/capture-screens.mjs --persona operator,qa
 *   node tools/screens/capture-screens.mjs --tiers
 *   node tools/screens/capture-screens.mjs --port 5174
 *
 * The run is READ-ONLY against the seed data: it opens dialogs and applies filters but
 * never submits, confirms, cancels, voids or saves. See prompts/capture-screens-per-persona.md.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outRoot = path.join(root, "audit-screens-inuse");

const SESSION_KEY = "bvn-checklist-current-user";
const DATA_KEY = "bvn-checklist-dataverse-v4-separated-supervisors-order-sessions";

const VIEWPORT = { width: 1440, height: 1000, deviceScaleFactor: 1.5 };
const TIER_WIDTHS = [1280, 1024, 768, 375];

/* ------------------------------------------------------------------ *
 * Browser resolution — same order as tools/docs/build-docs.mjs
 * ------------------------------------------------------------------ */

function findBrowser() {
  const programFiles = process.env["ProgramFiles"] ?? "C:\\Program Files";
  const programFilesX86 =
    process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const localAppData =
    process.env["LOCALAPPDATA"] ?? path.join(process.env["USERPROFILE"] ?? "", "AppData", "Local");
  const candidates = [
    process.env.CHROME_PATH,
    path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

/* ------------------------------------------------------------------ *
 * Dev server
 * ------------------------------------------------------------------ */

/** Start Vite and read the actual port from its stdout. Never assume 5173. */
function startDevServer() {
  return new Promise((resolve, reject) => {
    // Spawn vite's entry point directly rather than `npm run dev`. Going through npm on
    // Windows needs shell:true, which inserts cmd.exe + npm.cmd between us and node —
    // and killing that tree races, leaving an orphaned vite holding the port.
    const child = spawn(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js")], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let settled = false;
    let buffer = "";
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(
        new Error(
          "Vite did not print a 'Local: http://localhost:<port>/' line within 60s.\n" +
            "Start it manually with `npm run dev` and re-run with --port <port>.\n" +
            "Output so far:\n" +
            buffer,
        ),
      );
    }, 60_000);

    // Vite colours its output, so the port sits behind ANSI escapes:
    //   "Local:   \x1b[36mhttp://localhost:\x1b[1m5175\x1b[22m/". Strip them first.
    const stripAnsi = (value) => value.replace(/\[[0-9;]*m/g, "");

    const scan = (chunk) => {
      buffer += stripAnsi(chunk.toString());
      const match = buffer.match(/Local:\s+https?:\/\/localhost:(\d+)/i);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ port: Number(match[1]), child });
      }
    };
    child.stdout.on("data", scan);
    child.stderr.on("data", scan);
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}

/**
 * Stop the dev server we started. Vite is spawned as a direct child (no shell), so a
 * plain kill reaches it; on Windows a /T /F sweep still cleans up any esbuild helper.
 */
function stopDevServer(child) {
  return new Promise((resolve) => {
    if (child.pid === undefined) {
      child.kill();
      resolve();
      return;
    }
    child.kill();
    if (process.platform !== "win32") {
      resolve();
      return;
    }
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      shell: false,
    });
    killer.on("exit", () => resolve());
    killer.on("error", () => resolve());
  });
}

async function serverIsUp(port) {
  try {
    const response = await fetch(`http://localhost:${port}/`, { method: "GET" });
    return response.ok;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Run state
 * ------------------------------------------------------------------ */

const manifest = [];
const gaps = [];
const pageErrors = [];
let currentCapture = "(startup)";

function recordGap(file, persona, reason) {
  gaps.push({ file, persona, reason });
  console.log(`  GAP  ${file} — ${reason}`);
}

/* ------------------------------------------------------------------ *
 * Page helpers
 * ------------------------------------------------------------------ */

const settle = (page, ms = 400) =>
  new Promise((resolve) => setTimeout(resolve, ms)).then(() =>
    page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(true)))),
  );

/**
 * Click the first element matching `selector` whose text CONTAINS `text`.
 * Contains, never equality: every button carries an icon glyph before its label,
 * so textContent is "✎ Xác nhận", not "Xác nhận".
 */
async function clickByText(page, selector, text, { timeout = 8000 } = {}) {
  const handle = await page
    .waitForFunction(
      (sel, needle) => {
        const nodes = Array.from(document.querySelectorAll(sel));
        return (
          nodes.find((node) => (node.textContent || "").includes(needle)) ?? false
        );
      },
      { timeout },
      selector,
      text,
    )
    .catch(() => null);
  if (!handle) throw new Error(`no ${selector} containing ${JSON.stringify(text)}`);
  const element = handle.asElement();
  if (!element) throw new Error(`no element for ${selector} / ${text}`);
  await element.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await element.click();
  await settle(page);
  return true;
}

/** Wait until any element matching `selector` contains `text`. */
async function waitForText(page, selector, text, timeout = 8000) {
  await page.waitForFunction(
    (sel, needle) =>
      Array.from(document.querySelectorAll(sel)).some((node) =>
        (node.textContent || "").includes(needle),
      ),
    { timeout },
    selector,
    text,
  );
}

async function shot(page, persona, file, what, { fullPage = true, note = "" } = {}) {
  const rel = path.join(persona.dir, file).replace(/\\/g, "/");
  const abs = path.join(outRoot, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  await settle(page);
  await page.screenshot({ path: abs, fullPage });
  manifest.push({
    file: rel,
    persona: persona.label,
    route: what.route,
    what: what.what,
    note: note || what.note || "",
  });
  console.log(`  ok   ${rel}`);
}

/* ------------------------------------------------------------------ *
 * Session
 * ------------------------------------------------------------------ */

/**
 * Restore the seed data. The checklist editor autosaves 800ms after any change and
 * flushes again on unmount (src/App.tsx:711-729), so setting a point to Fail — which
 * 06-editor-fail.png needs — does persist. Dropping the data key makes the store re-seed
 * from src/data.ts on the next load. The session key is left alone so the persona stays
 * signed in.
 */
async function resetSeedData(page, { keepSession = true } = {}) {
  await page.evaluate(
    (dataKey, sessionKey, keep) => {
      localStorage.removeItem(dataKey);
      if (!keep) sessionStorage.removeItem(sessionKey);
    },
    DATA_KEY,
    SESSION_KEY,
    keepSession,
  );
  await page.reload({ waitUntil: "networkidle2" });
  await settle(page, 600);
}

async function signOut(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: "networkidle2" });
  await page.evaluate((key) => sessionStorage.removeItem(key), SESSION_KEY);
  await page.reload({ waitUntil: "networkidle2" });
  await settle(page);
}

/** Quick login is more robust than typing — it does not depend on input ordering. */
async function signIn(page, accountId) {
  await clickByText(page, ".quick-login-trigger", "Đăng nhập nhanh");
  await clickByText(page, ".quick-account-list button", accountId);
  await page.waitForSelector(".app-shell, .sidebar", { timeout: 10_000 });
  await settle(page, 600);
}

const navTo = (page, label) => clickByText(page, ".sidebar nav button", label);

/**
 * Below the drawer breakpoint the sidebar is off-canvas, so nav items cannot be clicked
 * until the hamburger opens it. See docs/04-design-system/04-responsive-rules.md §7.
 */
async function openDrawerIfNeeded(page, width) {
  if (width >= 900) return;
  const opened = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar");
    if (sidebar && sidebar.classList.contains("open")) return true;
    const menu = document.querySelector(".menu-btn");
    if (!menu) return false;
    menu.click();
    return true;
  });
  if (opened) await settle(page, 400);
}

/* ------------------------------------------------------------------ *
 * Persona definitions
 * ------------------------------------------------------------------ */

const PERSONAS = [
  { key: "operator", dir: "01-operator", label: "Operator", account: "OP001" },
  { key: "qa", dir: "02-qa", label: "QA Inspector", account: "QA001" },
  { key: "supervisor-operator", dir: "03-supervisor-operator", label: "Supervisor Operator", account: "SUP001" },
  { key: "supervisor-qa", dir: "04-supervisor-qa", label: "Supervisor QA", account: "SUPQA001" },
  { key: "quality-manager", dir: "05-quality-manager", label: "Quality Manager", account: "QM001" },
  { key: "admin", dir: "06-admin", label: "Administrator", account: "ADM001" },
];

/* ------------------------------------------------------------------ *
 * Flows
 * ------------------------------------------------------------------ */

/** Run one capture step, turning any failure into a recorded gap rather than an abort. */
async function step(persona, file, description, fn) {
  currentCapture = `${persona.dir}/${file}`;
  try {
    await fn();
  } catch (error) {
    recordGap(`${persona.dir}/${file}`, persona.label, `${description}: ${error.message}`);
  }
}

async function captureLogin(page, baseUrl) {
  const persona = { dir: "00-login", label: "—" };
  await signOut(page, baseUrl);

  await step(persona, "01-login.png", "login form", async () => {
    await page.waitForSelector(".login-card", { timeout: 10_000 });
    await shot(page, persona, "01-login.png", { route: "login", what: "The login form as it opens" });
  });

  await step(persona, "02-quick-accounts.png", "quick accounts", async () => {
    await clickByText(page, ".quick-login-trigger", "Đăng nhập nhanh");
    await page.waitForSelector(".quick-account-list", { timeout: 5000 });
    await shot(page, persona, "02-quick-accounts.png", {
      route: "login",
      what: "Đăng nhập nhanh expanded — all six demo accounts",
    });
    await clickByText(page, ".quick-login-trigger", "Đăng nhập nhanh"); // collapse
  });

  await step(persona, "03-login-error.png", "wrong password", async () => {
    const inputs = await page.$$(".login-card input");
    if (inputs.length < 2) throw new Error("login inputs not found");
    await inputs[0].click({ clickCount: 3 });
    await inputs[0].type("OP001");
    await inputs[1].click({ clickCount: 3 });
    await inputs[1].type("wrong-password");
    await clickByText(page, ".login-card button", "Đăng nhập");
    await page.waitForSelector(".alert.error", { timeout: 5000 });
    await shot(page, persona, "03-login-error.png", {
      route: "login",
      what: "Wrong password — the refusal message verbatim",
    });
  });
}

/**
 * Drill from the queue into a checklist editor: product type -> order session -> draft.
 *
 * The product type is not fixed. The Operator draft is seeded on GearBox
 * (PO-GB-2026-301) and the QA draft on Motor (src/data.ts:175,184), so try each type
 * until one offers a draft rather than assuming either.
 */
async function resetToProductType(page, queueLabel) {
  if (await page.$(".product-type-grid")) return;
  const width = page.viewport()?.width ?? VIEWPORT.width;
  // The app's own "← Chọn loại khác" back link is the cheapest route back to step 1.
  const wentBack = await page.evaluate(() => {
    const back = Array.from(document.querySelectorAll("button")).find((node) =>
      /Chọn loại khác/.test(node.textContent || ""),
    );
    if (!back) return false;
    back.click();
    return true;
  });
  if (wentBack) {
    await settle(page, 500);
    if (await page.$(".product-type-grid")) return;
  }
  // Otherwise bounce off the dashboard, which forces the queue route to remount.
  await openDrawerIfNeeded(page, width);
  await navTo(page, "Tổng quan");
  await settle(page, 500);
  await openDrawerIfNeeded(page, width);
  await navTo(page, queueLabel);
  await settle(page, 500);
}

async function openEditorFromQueue(page, queueLabel) {
  await resetToProductType(page, queueLabel);
  await page.waitForSelector(".product-type-grid", { timeout: 8000 });
  const types = await page.$$eval(".product-type-grid > button", (nodes) => nodes.length);
  for (let index = 0; index < types; index += 1) {
    await page.evaluate((i) => {
      document.querySelectorAll(".product-type-grid > button")[i]?.click();
    }, index);
    await settle(page, 700);
    const opened = await page.evaluate(() => {
      const draft = Array.from(document.querySelectorAll(".order-session-drafts button")).find(
        (node) => /Tiếp tục/.test(node.textContent || ""),
      );
      if (!draft) return false;
      draft.click();
      return true;
    });
    if (opened) {
      await settle(page, 900);
      await page.waitForSelector(".check-item", { timeout: 8000 });
      return;
    }
    await resetToProductType(page, queueLabel);
  }
  throw new Error("no seeded draft under any product type — the editor has no read-only entry point");
}

async function captureInspectorFlow(page, persona, opts) {
  const { queueLabel, dashboardWhat } = opts;

  await step(persona, "01-dashboard.png", "dashboard", async () => {
    await page.waitForSelector(".stats-grid, .page-head", { timeout: 10_000 });
    await shot(page, persona, "01-dashboard.png", { route: "dashboard", what: dashboardWhat });
  });

  await step(persona, "02-product-type.png", "product type step", async () => {
    await navTo(page, queueLabel);
    await page.waitForSelector(".product-type-grid", { timeout: 8000 });
    await shot(page, persona, "02-product-type.png", {
      route: opts.queueRoute,
      what: "Step 1 — the three product types",
    });
  });

  await step(persona, "03-order-list.png", "order list", async () => {
    await resetToProductType(page, opts.queueLabel);
    await clickByText(page, ".product-type-grid > button", opts.orderListType);
    await settle(page, 700);
    await shot(page, persona, "03-order-list.png", {
      route: opts.queueRoute,
      what: "Step 2 — orders in progress",
      note: "PO-GB-2026-309 carries two Part No. lines (GB-120-PL-STD, GB-140-PL-HD) — FR-10 evidence",
    });
  });

  await step(persona, "04-new-inspection.png", "new inspection form", async () => {
    const advanced = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const target = buttons.find(
        (node) => /Tạo đơn hàng/.test(node.textContent || "") && !node.disabled,
      );
      if (target) {
        target.click();
        return true;
      }
      return false;
    });
    if (!advanced) throw new Error("the 'Tạo đơn hàng' action is disabled — no new order can be started for this type");
    await settle(page, 700);
    await shot(page, persona, "04-new-inspection.png", {
      route: opts.queueRoute,
      what: "Step 3 — the header form (PO, Part No., Quantity, customer, Serial)",
    });
  });

  await step(persona, "05-editor-top.png", "checklist editor", async () => {
    await openEditorFromQueue(page, queueLabel);
    await shot(page, persona, "05-editor-top.png", {
      route: opts.editorRoute,
      what: "Checklist editor — header and point list",
    });
  });

  await step(persona, "06-editor-fail.png", "a Fail point revealed", async () => {
    const set = await page.evaluate(() => {
      const item = document.querySelector(".check-item");
      if (!item) return false;
      const fail = Array.from(item.querySelectorAll(".result-buttons button")).find((node) =>
        (node.textContent || "").includes("Fail"),
      );
      if (!fail) return false;
      fail.click();
      return true;
    });
    if (!set) throw new Error("no Fail button on the first checklist point");
    await settle(page, 600);
    await shot(page, persona, "06-editor-fail.png", {
      route: opts.editorRoute,
      what: "A point set to Fail — note field and photo area revealed",
      note: "Local editor state only; nothing submitted",
    });
  });

  await step(persona, "07-overall-photos.png", "overall photo section", async () => {
    const found = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("h2, h3, b, strong, .panel-head, .evidence-row"));
      const target = nodes
        .reverse()
        .find((node) => /Tổng quan sản phẩm/.test(node.textContent || ""));
      if (!target) return false;
      target.scrollIntoView({ block: "center" });
      return true;
    });
    if (!found) throw new Error("overall photo section not found");
    await shot(page, persona, "07-overall-photos.png", {
      route: opts.editorRoute,
      what: "Overall product photo section and its rule text",
    });
  });

  await step(persona, "08-summary-blocked.png", "blocked summary", async () => {
    await shot(page, persona, "08-summary-blocked.png", {
      route: opts.editorRoute,
      what: "Summary panel with submission blocked and the reason shown",
    });
  });

  await step(persona, "09-confirm-dialog.png", "confirm dialog", async () => {
    const opened = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const target = buttons.find((node) => /Xác nhận và gửi/.test(node.textContent || ""));
      if (!target || target.disabled) return false;
      target.click();
      return true;
    });
    if (!opened) throw new Error("the 'Xác nhận và gửi' action is absent or disabled on this draft");
    const appeared = await page
      .waitForSelector(".modal", { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!appeared) {
      // requestSignature validates first (src/App.tsx:3548-3557) and only opens the
      // dialog once the draft passes. Surface the refusal text as the reason.
      const refusal = await page.evaluate(() => {
        const alert = document.querySelector(".alert");
        return alert ? (alert.textContent || "").trim() : "";
      });
      throw new Error(
        refusal
          ? `validation blocks the dialog on the seeded draft — "${refusal}". Completing the draft would be a write.`
          : "the dialog did not open and no refusal message was shown",
      );
    }
    await shot(page, persona, "09-confirm-dialog.png", {
      route: opts.editorRoute,
      what: "The confirm dialog — NOT pressed",
      note: "Captured without confirming",
    });
    await page.evaluate(() => {
      const cancel = Array.from(document.querySelectorAll(".modal button")).find((node) =>
        /Quay lại|Hủy|Đóng/.test(node.textContent || ""),
      );
      cancel?.click();
    });
    await settle(page);
  });

  // The editor autosaved the Fail set in 06 — put the seed data back before continuing.
  await step(persona, "(reset)", "seed data reset after the editor pass", async () => {
    await resetSeedData(page);
  });

  await step(persona, "10-history.png", "history", async () => {
    await navTo(page, "Lịch sử");
    await settle(page, 700);
    await shot(page, persona, "10-history.png", {
      route: "history",
      what: "History list — this persona's own records only",
    });
  });

  await captureNgCase(page, persona, "12-ng-task.png");

  await step(persona, "11-history-detail.png", "history detail", async () => {
    await navTo(page, "Lịch sử");
    await settle(page, 600);
    await clickByText(page, ".row-link", "Chi tiết");
    await settle(page, 800);
    await shot(page, persona, "11-history-detail.png", {
      route: opts.editorRoute,
      what: "A history row opened via Chi tiết →",
      note: "For an inspector this reopens the record in its editor; only supervisors get a read-only detail view (src/App.tsx:4874)",
    });
  });
}

async function captureSupervisor(page, persona) {
  await step(persona, "01-dashboard.png", "dashboard", async () => {
    await page.waitForSelector(".stats-grid, .page-head", { timeout: 10_000 });
    await shot(page, persona, "01-dashboard.png", {
      route: "dashboard",
      what: "Tiles: awaiting confirmation, confirmed, open NG, Chờ phiếu đối ứng",
    });
  });

  await step(persona, "02-approval-queue.png", "approval queue", async () => {
    await navTo(page, "Xác nhận phiếu");
    await settle(page, 800);
    await shot(page, persona, "02-approval-queue.png", {
      route: "approval",
      what: "The confirmation queue — only this supervisor's kind of record",
    });
  });

  await step(persona, "03-approval-detail.png", "approval detail", async () => {
    const opened = await page.evaluate(() => {
      const row = document.querySelector(".approval-queue button, .approval-queue [role='button']");
      if (!row) return false;
      row.click();
      return true;
    });
    if (!opened) throw new Error("approval queue is empty for this supervisor");
    await settle(page, 700);
    await shot(page, persona, "03-approval-detail.png", {
      route: "approval",
      what: "A record open: header, inspector confirmation strip, point list",
    });
  });

  await step(persona, "04-confirm-dialog.png", "confirm dialog", async () => {
    const opened = await page.evaluate(() => {
      const target = Array.from(document.querySelectorAll(".decision-panel button")).find(
        (node) => /Xác nhận/.test(node.textContent || "") && !node.disabled,
      );
      if (!target) return false;
      target.click();
      return true;
    });
    if (!opened) throw new Error("no enabled confirm action (queue may be empty)");
    await page.waitForSelector(".modal", { timeout: 5000 });
    await shot(page, persona, "04-confirm-dialog.png", {
      route: "approval",
      what: "The confirm dialog — NOT pressed",
      note: "Captured without confirming",
    });
    await page.evaluate(() => {
      const cancel = Array.from(document.querySelectorAll(".modal button")).find((node) =>
        /Quay lại|Hủy|Đóng/.test(node.textContent || ""),
      );
      cancel?.click();
    });
    await settle(page);
  });

  await step(persona, "05-notifications.png", "notifications", async () => {
    await navTo(page, "Thông báo");
    await settle(page, 700);
    await shot(page, persona, "05-notifications.png", {
      route: "notifications",
      what: "Notification list with severities and unread state",
    });
  });

  await step(persona, "06-history.png", "history", async () => {
    await navTo(page, "Lịch sử");
    await settle(page, 700);
    await shot(page, persona, "06-history.png", {
      route: "history",
      what: "Confirmation history for this supervisor",
    });
  });

  await captureNgCase(page, persona, "08-ng-case.png");

  await step(persona, "07-history-detail.png", "history detail", async () => {
    await navTo(page, "Lịch sử");
    await settle(page, 600);
    await clickByText(page, ".row-link", "Chi tiết");
    await settle(page, 800);
    await shot(page, persona, "07-history-detail.png", {
      route: "history",
      what: "One confirmed record opened read-only",
    });
  });
}

async function captureQualityManager(page, persona) {
  await step(persona, "01-dashboard-kpis.png", "KPI row", async () => {
    await page.waitForSelector(".qm-stats, .stats-grid, .page-head", { timeout: 10_000 });
    await shot(page, persona, "01-dashboard-kpis.png", {
      route: "dashboard",
      what: "KPI row: failure rate, NG rate, backlog, overdue, awaiting counterpart",
    });
  });

  await step(persona, "02-dashboard-quality-by-type.png", "quality by type", async () => {
    await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("h2, .panel-head"));
      nodes.find((n) => /Chất lượng theo loại|Trạng thái hồ sơ/.test(n.textContent || ""))
        ?.scrollIntoView({ block: "center" });
    });
    await shot(page, persona, "02-dashboard-quality-by-type.png", {
      route: "dashboard",
      what: "Quality by product type and the status mix",
    });
  });

  await step(persona, "03-recent-records.png", "recent records", async () => {
    await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("h2, .panel-head"));
      nodes.find((n) => /Hồ sơ gần đây/.test(n.textContent || ""))?.scrollIntoView({ block: "center" });
    });
    await shot(page, persona, "03-recent-records.png", {
      route: "dashboard",
      what: "The recent-records audit list",
    });
  });

  await step(persona, "04-reports-filters.png", "reports", async () => {
    await navTo(page, "Báo cáo");
    await settle(page, 900);
    await shot(page, persona, "04-reports-filters.png", {
      route: "reports",
      what: "Reports with the filter bar and all five charts",
    });
  });

  await step(persona, "05-reports-filtered.png", "reports filtered", async () => {
    const applied = await page.evaluate(() => {
      const select = document.querySelector(".report-filterbar select, .filterbar select");
      if (!select || select.options.length < 2) return false;
      select.selectedIndex = 1;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    });
    if (!applied) throw new Error("no filter control with more than one option");
    await settle(page, 800);
    await shot(page, persona, "05-reports-filtered.png", {
      route: "reports",
      what: "Reports after applying a filter",
      note: "Filter is view state only — no data written",
    });
  });
}

async function captureAdmin(page, persona) {
  await step(persona, "01-templates-list.png", "templates", async () => {
    await page.waitForSelector(".template-selector, .page-head", { timeout: 10_000 });
    await shot(page, persona, "01-templates-list.png", {
      route: "templates",
      what: "Template versions and their statuses",
    });
  });

  await step(persona, "02-template-points.png", "template points", async () => {
    await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("h2, .panel-head"));
      nodes.find((n) => /Cấu trúc mẫu/.test(n.textContent || ""))?.scrollIntoView({ block: "center" });
    });
    await shot(page, persona, "02-template-points.png", {
      route: "templates",
      what: "The point editor for a version, and the version timeline",
    });
  });

  const tab = async (label, file, what) => {
    await step(persona, file, `admin tab ${label}`, async () => {
      await navTo(page, "Quản trị");
      await settle(page, 500);
      await clickByText(page, ".tabs button", label);
      await settle(page, 700);
      await shot(page, persona, file, { route: "admin", what });
    });
  };

  await tab("Người dùng", "03-admin-users.png", "User list with roles and assignments");
  await tab("Line", "04-admin-lines.png", "The production line catalogue");
  await tab("Shift", "05-admin-shifts.png", "The work shift catalogue");
  await tab("Cấu hình", "06-admin-config.png", "Configuration: sampling rates, photo limits, escalation");

  await step(persona, "07-pending-transfers.png", "pending transfers", async () => {
    const found = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("h2, .panel-head"));
      const target = nodes.find((n) => /Chuyển người ký|người ký đang chờ/.test(n.textContent || ""));
      if (!target) return false;
      target.scrollIntoView({ block: "center" });
      return true;
    });
    if (!found) throw new Error("pending-transfer panel not present (no pending transfers seeded)");
    await shot(page, persona, "07-pending-transfers.png", {
      route: "admin",
      what: "The pending-confirmation transfer panel",
    });
  });
}

/** Enter `ng` from the dashboard tile — it is reachable but never in the nav. */
async function captureNgCase(page, persona, file, dashboardLabel = "Tổng quan") {
  await step(persona, file, "NG case", async () => {
    await navTo(page, dashboardLabel);
    await settle(page, 600);
    const entered = await page.evaluate(() => {
      const tile = Array.from(document.querySelectorAll(".stat-card, .stat-card-action, .quick")).find(
        (node) => /NG đang mở/.test(node.textContent || ""),
      );
      if (!tile) return false;
      tile.click();
      return true;
    });
    if (!entered) throw new Error("no 'NG đang mở' tile on this persona's dashboard");
    await settle(page, 900);
    const onNg = await page.evaluate(() =>
      Boolean(document.querySelector(".ng-grid, .ng-card")) ||
      /NON-CONFORMITY/.test(document.body.textContent || ""),
    );
    if (!onNg) throw new Error("the NG tile did not open the NG screen (no open case for this persona)");
    await shot(page, persona, file, {
      route: "ng",
      what: "NG case list — entered from the dashboard tile, not the nav bar",
      note: "ng is reachable but deliberately absent from the menu (src/App.tsx:961-975)",
    });
  });
}

/* ------------------------------------------------------------------ *
 * Responsive tiers
 * ------------------------------------------------------------------ */

const TIER_TARGETS = {
  operator: [["dashboard", "Tổng quan"], ["editor", "Kiểm tra"], ["history", "Lịch sử"]],
  qa: [["dashboard", "Tổng quan"], ["editor", "Kiểm tra QA"], ["history", "Lịch sử"]],
  "supervisor-operator": [["dashboard", "Tổng quan"], ["approval", "Xác nhận phiếu"], ["history", "Lịch sử"]],
  "supervisor-qa": [["dashboard", "Tổng quan"], ["approval", "Xác nhận phiếu"], ["history", "Lịch sử"]],
  "quality-manager": [["dashboard", "Tổng quan"], ["reports", "Báo cáo"]],
  admin: [["templates", "Mẫu checklist"], ["admin", "Quản trị"]],
};

async function captureTiers(page, persona) {
  const targets = TIER_TARGETS[persona.key] ?? [];
  for (const [base, navLabel] of targets) {
    for (const width of TIER_WIDTHS) {
      const file = `tiers/${base}@${width}.png`;
      await step(persona, file, `tier ${base}@${width}`, async () => {
        await page.setViewport({ ...VIEWPORT, width });
        await settle(page, 400);
        // Below 900 the sidebar is a drawer, so nav items are only reachable once it is open.
        await openDrawerIfNeeded(page, width);
        if (base === "editor") {
          await openEditorFromQueue(page, navLabel);
        } else {
          await navTo(page, navLabel);
        }
        await settle(page, 700);
        await shot(
          page,
          persona,
          file,
          {
            route: base,
            what: `${base} at ${width}px — ${width >= 1180 ? "ExtraLarge" : width >= 900 ? "Large" : width >= 640 ? "Medium (drawer)" : "Small (drawer)"}`,
            note: "Viewport-framed, not full page — see Reading these captures",
          },
          { fullPage: false },
        );
      });
    }
  }
  await page.setViewport(VIEWPORT);
}

/* ------------------------------------------------------------------ *
 * Index
 * ------------------------------------------------------------------ */

async function writeIndex(port, withTiers, personaKeys) {
  const lines = [];
  lines.push("# Captured interfaces — per persona");
  lines.push("");
  lines.push(
    "A visual record of the **BVN Online Checklist 16 Point** mockup as it actually runs, " +
      "captured from the dev server against the seed data.",
  );
  lines.push("");
  lines.push(
    "Generated by `tools/screens/capture-screens.mjs`. These are **audit references, not " +
      "golden images** — the confirm dialog shows a live clock and the seed data carries " +
      "relative dates, so they are not byte-reproducible. Do not build a pixel-diff gate on them.",
  );
  lines.push("");
  lines.push(`Run: ${new Date().toISOString()} · viewport ${VIEWPORT.width}×${VIEWPORT.height} @${VIEWPORT.deviceScaleFactor}x · personas: ${personaKeys.join(", ")}${withTiers ? " · tiers on" : ""}`);
  lines.push("");
  lines.push("The run is **read-only**: dialogs are opened and filters applied, but nothing is submitted, confirmed, cancelled, voided or saved.");
  lines.push("");
  lines.push("Desktop captures are full-page; tier captures are viewport-framed at 1000 px tall.");
  lines.push("");
  lines.push("## Reading these captures");
  lines.push("");
  lines.push(
    "`.topbar` and `.sidebar` are `position: fixed` (src/styles.css:448, :810), so they are " +
      "pinned to the viewport rather than to the document. A full-page screenshot stitches " +
      "the whole scroll height, but a fixed element is painted only once, at its viewport " +
      "position. On a tall screen — the checklist editor is about 2,750 CSS px — the sidebar " +
      "therefore fills only the top ~930 px of the image and the rest of the column is bare. " +
      "**That is an artefact of the capture, not a layout defect:** in a real browser the " +
      "sidebar always fills the viewport, it simply does not scroll with the content.",
  );
  lines.push("");
  lines.push(
    "Because of that, the per-tier captures under `<persona>/tiers/` are **viewport-framed** " +
      "(1000 px tall, not full page). Those shots exist to answer \"how does the chrome and " +
      "layout respond at this width\", so the viewport is the honest frame. The desktop " +
      "captures remain full-page, because there the point is the content.",
  );
  lines.push("");
  lines.push("## Captures");
  lines.push("");
  lines.push("| File | Persona | Route / step | What it shows | Notes |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const row of manifest) {
    lines.push(
      `| \`${row.file}\` | ${row.persona} | \`${row.route}\` | ${row.what} | ${row.note || "—"} |`,
    );
  }
  lines.push("");
  lines.push("## Gaps");
  lines.push("");
  if (gaps.length === 0) {
    lines.push("None — every planned capture was taken.");
  } else {
    lines.push("| Planned file | Persona | Why it is missing |");
    lines.push("| --- | --- | --- |");
    for (const gap of gaps) {
      lines.push(`| \`${gap.file}\` | ${gap.persona} | ${gap.reason} |`);
    }
  }
  lines.push("");
  lines.push("## Page errors");
  lines.push("");
  if (pageErrors.length === 0) {
    lines.push("None. No `pageerror` fired and no `console.error` was emitted during the run.");
  } else {
    lines.push("| Screen being captured | Type | Message |");
    lines.push("| --- | --- | --- |");
    for (const error of pageErrors) {
      lines.push(`| \`${error.where}\` | ${error.type} | ${error.message.replace(/\|/g, "\\|")} |`);
    }
  }
  if (pageErrors.some((error) => error.message.includes("favicon.ico"))) {
    lines.push("");
    lines.push(
      "The favicon.ico 404 is expected and harmless: index.html declares no favicon, so " +
        "the browser requests the default path and Vite has nothing to serve. It is not a " +
        "defect in any screen — though the app does ship without a favicon.",
    );
  }
  lines.push("");
  lines.push("## How to regenerate");
  lines.push("");
  lines.push("```powershell");
  lines.push("npm run screens:capture              # every persona, desktop width");
  lines.push("npm run screens:capture -- --tiers   # plus 1280 / 1024 / 768 / 375");
  lines.push("npm run screens:capture -- --persona operator,qa");
  lines.push(`npm run screens:capture -- --port ${port}   # skip port auto-detection`);
  lines.push("```");
  lines.push("");
  lines.push(
    "The script starts Vite itself if it is not already running, reads the actual port from " +
      "its output, and stops what it started.",
  );
  lines.push("");
  await writeFile(path.join(outRoot, "README.md"), lines.join("\n") + "\n", "utf8");
  await writeFile(
    path.join(outRoot, "manifest.json"),
    JSON.stringify({ generated: new Date().toISOString(), manifest, gaps, pageErrors }, null, 2),
    "utf8",
  );
}

/* ------------------------------------------------------------------ *
 * Main
 * ------------------------------------------------------------------ */

function parseArgs(argv) {
  const args = { personas: null, tiers: false, port: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--tiers") args.tiers = true;
    else if (argv[i] === "--persona") args.personas = argv[++i]?.split(",").map((s) => s.trim());
    else if (argv[i] === "--port") args.port = Number(argv[++i]);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const browserPath = findBrowser();
  if (!browserPath) {
    console.error(
      "No Chrome or Edge found.\n" +
        "Set CHROME_PATH to a Chrome/Edge executable, or install one, then re-run.",
    );
    process.exit(1);
  }

  let port = args.port;
  let devServer = null;
  if (port) {
    if (!(await serverIsUp(port))) {
      console.error(`Nothing is listening on http://localhost:${port}. Start it with \`npm run dev\`.`);
      process.exit(1);
    }
    console.log(`Using the dev server already running on port ${port}.`);
  } else {
    console.log("Starting the dev server...");
    const started = await startDevServer();
    port = started.port;
    devServer = started.child;
    console.log(`Dev server on port ${port}.`);
  }
  const baseUrl = `http://localhost:${port}/`;

  const selected = args.personas
    ? PERSONAS.filter((p) => args.personas.includes(p.key))
    : PERSONAS;
  if (selected.length === 0) {
    console.error(`No persona matched ${JSON.stringify(args.personas)}. Known: ${PERSONAS.map((p) => p.key).join(", ")}`);
    process.exit(1);
  }

  if (args.personas) {
    // Subset run: clear only what this run will rewrite, so other personas survive.
    for (const persona of selected) {
      await rm(path.join(outRoot, persona.dir), { recursive: true, force: true });
    }
  } else {
    await rm(outRoot, { recursive: true, force: true });
  }
  await mkdir(outRoot, { recursive: true });

  const browser = await puppeteer.launch({
    executablePath: browserPath,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport(VIEWPORT);
    page.on("pageerror", (error) =>
      pageErrors.push({ where: currentCapture, type: "pageerror", message: String(error.message ?? error) }),
    );
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const url = message.location()?.url ?? "";
      pageErrors.push({
        where: currentCapture,
        type: "console.error",
        message: url ? `${message.text()} — ${url}` : message.text(),
      });
    });

    if (!args.personas) {
      console.log("\n00-login");
      await captureLogin(page, baseUrl);
    }

    for (const persona of selected) {
      console.log(`\n${persona.dir}  (${persona.account})`);
      await signOut(page, baseUrl);
      try {
        await signIn(page, persona.account);
      } catch (error) {
        recordGap(`${persona.dir}/*`, persona.label, `could not sign in as ${persona.account}: ${error.message}`);
        continue;
      }

      if (persona.key === "operator") {
        await captureInspectorFlow(page, persona, {
          queueLabel: "Kiểm tra",
          queueRoute: "new",
          editorRoute: "inspection",
          orderListType: "GearBox",
          dashboardWhat: "Landing dashboard: own drafts, submitted, awaiting confirmation, recent work",
        });
      } else if (persona.key === "qa") {
        await captureInspectorFlow(page, persona, {
          queueLabel: "Kiểm tra QA",
          queueRoute: "qa-queue",
          editorRoute: "qa-inspection",
          orderListType: "Motor",
          dashboardWhat: "Landing dashboard with QA sampling progress per order",
        });
      } else if (persona.key.startsWith("supervisor")) {
        await captureSupervisor(page, persona);
      } else if (persona.key === "quality-manager") {
        await captureQualityManager(page, persona);
      } else if (persona.key === "admin") {
        await captureAdmin(page, persona);
      }

      if (args.tiers) {
        console.log(`  tiers`);
        await captureTiers(page, persona);
      }
    }

    // The only write in the run is the autosaved Fail in 06-editor-fail.png, which is
    // reset immediately after that persona's editor pass. Reset once more at the end so
    // the app is left exactly as it was found.
    await resetSeedData(page, { keepSession: false });

    await writeIndex(port, args.tiers, selected.map((p) => p.key));
  } finally {
    await browser.close();
    if (devServer) await stopDevServer(devServer);
  }

  console.log(`\n${manifest.length} captures, ${gaps.length} gaps, ${pageErrors.length} page errors.`);
  console.log(`Index: audit-screens-inuse/README.md`);
}

main().catch((error) => {
  console.error(`\ncapture-screens failed: ${error.message}`);
  process.exit(1);
});
