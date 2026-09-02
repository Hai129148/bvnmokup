# Capture every interface, per persona, from the running mockup

You are producing a complete visual record of the **BVN Online Checklist 16 Point** mockup
as it actually runs — every screen and every notable state, for each of the six personas —
into `audit-screens-inuse/`.

These captures are the reference an auditor or a Canvas builder compares against. A screen
that exists in the code but is missing from the capture set is a gap in the record, and a
capture that shows a stale or half-loaded screen is worse than none.

Two deliverables, not one:

1. **`tools/screens/capture-screens.mjs`** — a repeatable script, so the set can be
   regenerated after any UI change instead of hand-driven again.
2. **`audit-screens-inuse/`** — the PNGs plus an index that says what each one shows.

## Ground rules

1. **Capture, do not mutate.** The run is read-only against the seed data. Open dialogs,
   expand panels, apply filters — but do **not** submit, confirm, cancel a draft, void, or
   save master data. A write changes the seed state and every later capture with it.
   If a post-write state is genuinely needed, it goes in a final pass, and the run resets
   the data afterwards (§Resetting state).
2. **A capture is evidence, so it must be honest.** Never capture a screen that is still
   loading, that shows an error you introduced, or that you navigated to by URL when the
   app has no URL routing. If a screen will not open for a persona, that is a finding for
   the index — not a screenshot of the wrong screen.
3. **Reset between personas.** Sign out by clearing session storage and reloading, never by
   reusing a session. Role-dependent chrome is exactly what is being captured.
4. **Full page, not the fold.** The checklist editor is far taller than any viewport.
   Capture `fullPage: true` unless the point of the shot is the fold itself.
5. **Wait for a real signal, not a fixed sleep.** Wait for a selector or for text that only
   the target screen has. A `setTimeout` that happened to work once will fail on a slower run.
6. **These are audit references, not golden images.** The confirm dialog shows a live clock
   and the seed data carries dates, so shots are not byte-reproducible. Do not build a
   pixel-diff gate on them.
7. **Record what you could not capture** and why. An honest index with eight gaps is more
   useful than a folder that silently omits them.

## Prerequisites

| Need | Already present |
| --- | --- |
| Dev server | `npm run dev` (Vite) |
| Browser driver | `puppeteer-core` is a devDependency |
| A browser | Chrome or Edge; reuse the `findBrowser()` resolution order in `tools/docs/build-docs.mjs` — `$CHROME_PATH`, then Chrome, then Edge |

**Detect the port; do not assume 5173.** Vite takes the next free port when 5173 is busy —
a run in this repository has already landed on 5174. Start the server, read its stdout for
the `Local: http://localhost:<port>/` line, and use that. Fail loudly if it never appears.

Stop the dev server when the run finishes.

## The personas and their accounts

Password for all six is `demo`.

| # | Persona | Account | Lands on | Reachable routes |
| --- | --- | --- | --- | --- |
| 1 | Operator | `OP001` | `dashboard` | dashboard, new, inspection, history, ng |
| 2 | QA Inspector | `QA001` | `dashboard` | dashboard, qa-queue, qa-inspection, history, ng |
| 3 | Supervisor Operator | `SUP001` | `dashboard` | dashboard, approval, notifications, history, ng |
| 4 | Supervisor QA | `SUPQA001` | `dashboard` | dashboard, approval, notifications, history, ng |
| 5 | Quality Manager | `QM001` | `dashboard` | dashboard, reports |
| 6 | Administrator | `ADM001` | `templates` | templates, admin |

Source of truth: `navByRole` / `routeAccessByRole` / `defaultRouteByRole`, `src/App.tsx:914-936`.
**Re-read them** — if a role's routes have changed, the code is right and this table is stale.

Note the asymmetry that must show up in the captures: `inspection`, `qa-inspection` and `ng`
are reachable but **not in the menu**, so they are entered from a card, a row or a
notification — never from the nav bar.

## What to capture

Aim for every screen each persona can reach, plus the states that carry a rule. The
per-screen layout and role variants are in `docs/04-design-system/03-screen-inventory.md`.

### Pre-authentication

| Capture | State |
| --- | --- |
| `00-login/01-login.png` | The login form as it opens |
| `00-login/02-quick-accounts.png` | *Đăng nhập nhanh* expanded, showing all six demo accounts |
| `00-login/03-login-error.png` | After a wrong password — the refusal message verbatim |

### Operator — `01-operator/`

| Capture | State |
| --- | --- |
| `01-dashboard.png` | Landing dashboard: own drafts, submitted, awaiting confirmation, recent work |
| `02-product-type.png` | Step 1, the three product types |
| `03-order-list.png` | Step 2, orders in progress. **Include `PO-GB-2026-309`, which carries two Part Nos.** — the two lines and their separate targets are the FR-10 evidence |
| `04-new-inspection.png` | Step 3, the header form; note the Part No. field listing the Part Nos. already on the PO |
| `05-editor-top.png` | Checklist editor, header and first points |
| `06-editor-fail.png` | A point set to `Fail`, with its note field and photo area revealed |
| `07-overall-photos.png` | The overall product photo section and its rule text |
| `08-summary-blocked.png` | The summary panel with submission blocked and the reason shown |
| `09-confirm-dialog.png` | The confirm dialog — identity, timestamp, statement, one Confirm button. **Do not press it** |
| `10-history.png` | History list, own Operator records only |
| `11-history-detail.png` | One record opened, read-only |
| `12-ng-task.png` | An NG re-inspection task, if one is visible to this persona |

### QA Inspector — `02-qa/`

Same shape, plus what is specific to QA:

`01-dashboard.png` (with sampling progress per order), `02-product-type.png` (only types
enabled for sampling), `03-order-list.png`, `04-new-inspection.png`, `05-editor-top.png`,
`06-editor-fail.png`, `07-confirm-dialog.png`, `08-history.png`.

### Supervisor Operator — `03-supervisor-operator/` · Supervisor QA — `04-supervisor-qa/`

Capture both, separately — the whole point of the split role is that each sees only its own
kind of record.

| Capture | State |
| --- | --- |
| `01-dashboard.png` | Tiles: awaiting confirmation, confirmed, open NG, **Chờ phiếu đối ứng** |
| `02-approval-queue.png` | The confirmation queue |
| `03-approval-detail.png` | A record open: header, inspector confirmation strip, point list |
| `04-confirm-dialog.png` | The confirm dialog. **Do not press Confirm** |
| `05-notifications.png` | The notification list with severities and unread state |
| `06-history.png` | Confirmed records only |
| `07-ng-case.png` | An NG case visible to this supervisor, if any |

### Quality Manager — `05-quality-manager/`

| Capture | State |
| --- | --- |
| `01-dashboard-kpis.png` | The KPI row: failure rate, NG rate, backlog, overdue, awaiting counterpart |
| `02-dashboard-quality-by-type.png` | Quality by product type and the status mix |
| `03-recent-records.png` | The recent-records audit list |
| `04-reports-filters.png` | Reports with the filter bar |
| `05-reports-filtered.png` | After applying a filter — period, product type or line |
| `06-reports-unit.png` | One unit drilled into |

### Administrator — `06-admin/`

| Capture | State |
| --- | --- |
| `01-templates-list.png` | Template versions and their statuses |
| `02-template-points.png` | The point editor for a version |
| `03-admin-users.png` | User list with roles and assignments |
| `04-admin-lines-shifts.png` | The line and shift catalogues |
| `05-admin-config.png` | Configuration: sampling rates, photo limits, escalation |
| `06-pending-transfers.png` | The pending-confirmation transfer panel |

### Optional — responsive tiers

If asked for tiers, repeat a representative subset at **1280 / 1024 / 768 / 375** into
`<persona>/tiers/`, named `<base>@<width>.png`. The subset that matters: dashboard, the
checklist editor, the approval queue, and one list screen — these are where the drawer,
the wrapping stat row and the gallery reflow are decided. The rules are in
`docs/04-design-system/04-responsive-rules.md` §11.

## Driving the app

These are the mechanics that work for this app. Use them rather than rediscovering them.

**Sign in — prefer quick login.** The login screen has a *Đăng nhập nhanh* panel listing
all six demo accounts. Expand it, then click the account button containing the employee
code. It is more robust than typing, because it does not depend on input ordering. Fall
back to typing into the two inputs (account, then password) and pressing *Đăng nhập*.

**Reset between personas.**

```js
await page.evaluate(() => sessionStorage.clear());
await page.reload({ waitUntil: "networkidle2" });
```

`sessionStorage` holds the signed-in user (`bvn-checklist-current-user`); `localStorage`
holds the data (`bvn-checklist-dataverse-v4-separated-supervisors-order-sessions`).
Clearing only the session signs out without disturbing the seed data — which is what you
want between personas.

**Clicking.** Buttons and nav items contain an icon glyph before the label, so
`textContent` is `"✎ Xác nhận"`, not `"Xác nhận"`. **Match on contains, never on exact
equality** — an anchored regex silently finds nothing and the run continues on the wrong
screen. Prefer a stable class from `src/styles.css` where one exists.

**Entering the screens that are not in the menu.** `inspection` and `qa-inspection` open by
clicking a draft or an order row; `ng` opens from a dashboard card, a history row or a
notification. There is no URL to navigate to — the app has no router, and the shell guards
every route (`docs/03-app-logic/01-navigation-and-routing.md`).

**Viewport.** 1440 × 1000 at `deviceScaleFactor: 1.5` reads well and keeps files small.
Use `fullPage: true` for anything longer than the viewport.

**Errors are findings.** Attach `page.on("pageerror")` and `page.on("console")`, and record
anything they emit next to the capture it belongs to. A screen that renders but logs an
exception is worth knowing about.

### Resetting state

If the run ever writes — and it should not, except in a deliberate final pass — restore
the seed data before finishing:

```js
await page.evaluate(() => {
  localStorage.removeItem("bvn-checklist-dataverse-v4-separated-supervisors-order-sessions");
  sessionStorage.removeItem("bvn-checklist-current-user");
});
await page.reload({ waitUntil: "networkidle2" });
```

## The index

Write `audit-screens-inuse/README.md`. One row per capture:

| File | Persona | Route / step | What it shows | Notes |
| --- | --- | --- | --- | --- |
| `01-operator/03-order-list.png` | Operator | `new` step 2 | Orders in progress | `PO-GB-2026-309` appears twice — two Part No. lines, targets 0/2 and 1/4 |

Then a short section listing:

- **Gaps** — anything you could not capture, and why (no seed data for that state, the
  persona cannot reach it, a dialog needs a write).
- **Page errors** — anything the console emitted, with the screen it happened on.
- **How to regenerate** — the exact command.

## The script

Write `tools/screens/capture-screens.mjs` and add `"screens:capture"` to `package.json`,
alongside the existing `docs:pdf`. Follow the conventions already in
`tools/docs/build-docs.mjs`: resolve the browser the same way, fail loudly with an
actionable message, and print each file as it is written.

It should support:

| Flag | Effect |
| --- | --- |
| *(none)* | Every persona, every capture |
| `--persona operator,qa` | A subset |
| `--tiers` | Also capture the responsive subset at the four widths |
| `--port 5174` | Skip auto-detection |

Start the dev server yourself if it is not already running, and stop what you started.

## Verification before you finish

Report the result of each:

1. Every persona in the table has a folder, and every folder has captures.
2. Every route reachable by a persona appears at least once for that persona — cross-check
   against `routeAccessByRole`, not against this prompt.
3. No capture is of a loading or half-rendered screen. Open a sample of at least eight and
   look at them.
4. The Operator order list shows `PO-GB-2026-309` as two lines — proof the FR-10 behaviour
   is captured, not just claimed.
5. Both supervisor folders exist and differ: each shows only its own kind of record.
6. The confirm dialog is captured for at least one inspector and one supervisor, and
   **nothing was confirmed**.
7. `audit-screens-inuse/README.md` has a row for every PNG, and every PNG has a row.
8. The seed data is unchanged: reload the app and confirm the dashboard counts match a
   fresh state. If the run wrote anything, say what and confirm the reset.
9. `npm run screens:capture` runs clean from a stopped server.
10. `npm test` still passes — this run should not have touched `src/`.

## Stop and ask

- A state cannot be reached without writing data (for example, a post-submit confirmation
  banner). Say which, and whether a final write-then-reset pass is wanted.
- The seed data contains no example of a state — an empty NG list for a persona, no overdue
  record. Capturing an empty state is fine, but say that is what it is.
- A screen errors or renders blank. Capture it, record the console output, and report it as
  a defect rather than quietly skipping it.

## How to invoke this

```text
Follow prompts/capture-screens-per-persona.md.
Scope: <all | operator,qa | supervisors only>
Tiers: <no | yes>
```

With no scope, capture all six personas at desktop width first and write the index; add
tiers only if asked. A complete, honestly indexed desktop set is worth more than a partial
set with four widths each.
