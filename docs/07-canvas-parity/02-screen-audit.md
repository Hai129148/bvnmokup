# Canvas Screen Audit — per prompts/audit-canvas-screens.md

Run 1 (2026-08-31). Scope: all 14 screens + shell, both axes. Method: five parallel
audits of the synced coauthoring YAML against the `src/App.tsx` components (behaviour)
and `docs/04-design-system/` (design), then S1 fixes on every screen, then tractable
S2s. All fixes compiled per batch (0 errors; the 13 pre-existing delegation warnings are
the unchanged baseline), pushed to the live session, and verified across a server
round-trip. `npm test`: pass (exit 0), `src/` untouched.

**Screen-table correction** (ground rules 2/9): the prompt's table describes an
aspirational 15-screen split (`ScrProductType`/`ScrOrderSession`/`ScrNewInspection`,
prefix `InsEdit`, `ScrLogin` labelled `dashboard`). The shipped app implements the same
12 routes as 13 shell screens + `ScrLogin`: the wizard steps are step-states inside
`ScrNew`/`ScrQaQueue`; editor prefixes are `Insp`/`QaIns`. Also stale:
`03-screen-inventory.md:180` assigns "Dashboard & báo cáo chất lượng" to ScrQmDashboard
(the mockup gives it to Reports and titles the QM dashboard "Tổng quan chất lượng · {name}"),
and `:341` says the Approval eyebrow is "SUPERVISOR" (the mockup uses the role-branched
pair when the queue is populated). Mockup wins; this note is the doc correction.

**Also established:** `DashboardInsights` (`App.tsx:2022`) is defined but never rendered
in the mockup — the earlier ledger row about its five panels is void; the live mockup
Dashboard has exactly four tiles plus the QM tile at `App.tsx:1684-1693`.

## Fixed this run

| # | Screen | Sev | Finding | Fix | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | ScrDashboard | S1 | Supervisor tiles (Đã ký/Chờ ký/ShipmentOK) counted both kinds — `canSupervisorHandleInspection`'s kind half dropped | `bvnv2_inspectiontype` predicate added to `locStat1/2/4` supervisor branches | `domain.ts:66-74` / OnVisible |
| 2 | ScrHistory | S1 | Supervisor scope missing own-kind predicate | kind predicate added to the supervisor branch filter | `domain.ts:110-123` / `galHistRows.Items` |
| 3 | ScrNg | S1 | Deep-link branch returned ANY case by id (incl. `PendingSignatures` and other users') | `galNgCases.Items` rebuilt: role-scoped set first (PendingSignatures always excluded for the four roles), id/list narrowing second | `domain.ts:140-161` |
| 4 | ScrNg | S1 | Supervisor scope keyed on `OwnerUserId` (operator-side only) — SupervisorQA saw nothing | per-side scope via `OperatorInspectionId/QaInspectionId → ApproverId` | `domain.ts:156-159` |
| 5 | ScrApproval | S1 | Post-sign verdict from "has a Fail" only — mismatch-only pairs announced as Shipment OK | message now read from the server-derived `bvnv2_crosscheckoutcome` after `BVN_ReconcileInspectionPair` | `domain.ts:963-974` |
| 6 | ScrNew+ScrQaQueue | S1 | Order Work Sessions never created/paused by the app (F1) | on new-line create: pause the user's other Active session, create the session row (code, line fields, template, QA rate+target), link the inspection | `store.tsx:397-461, 1392-1402` |
| 7 | ScrNew | S1 | Operator quota guard read stale OnVisible counters — bypassable on resume (F2) | submit-time guard computes reserved live (kind, PO+Part, round 1, status-safe, distinct serials) | `store.tsx:1332-1341`, `domain.ts:947-954` |
| 8 | ScrQaQueue | S2 | QA over-sample dialog fired wrongly from stale target (F3) | guard computes reserved and target live (session `qatarget` honored, else rate×qty) | `App.tsx:2996-3007` |
| 9 | ScrNew+ScrQaQueue | S1 | Line consistency for type/description/customer never checked (F4) | `locRefType` exposed; three line-scoped guards added with `domain.ts:570/574/576` verbatim strings; product-level dup strings restored to the `App.tsx:2913-2921` verbatim pair (correcting a Run-3 mis-map); serial pair restored to `App.tsx:2957-2961`; quota string restored to the store+UI composite | `domain.ts:553-577` |
| 10 | ScrInspection+ScrQaInspection | S1 | Verdict change wiped photos only locally — Dataverse evidence stayed Active and returned on reload (#1) | verdict handlers deactivate the point's evidence rows (`bvnv2_isactive → Removed`) before clearing the collection | `domain.ts:217-237`, `storeLogic.ts:101-131` |
| 11 | ScrInspection+ScrQaInspection | S1 | Stale Fail note survived verdict flips and re-committed on FocusOut (#2) | `Reset(txt{P}RowNote)` in both verdict handlers (`Reset:` property not supported on ModernTextInput — compiler-verified) | `domain.ts:227-236` |
| 12 | ScrInspection+ScrQaInspection | S1 | Optional points (`bvnv2_isrequired = No`) hard-blocked submit (#3) | first validation branch joins the item's required flag | `domain.ts:194-195` |
| 13 | ScrInspection+ScrQaInspection | S1 | Void allowed after the counterpart's Supervisor confirmed (#4) | void Visible adds the counterpart-signed check | `store.tsx:1147` |
| 14 | ScrReports | S1 | KPI base was raw submitted rows: not confirmed, not latest-round, row-not-unit (R1-R3) | cards 1-2 rebuilt on `bvnv2_islatestcompletedqualityround` (server-maintained confirmed-latest flag) with PO\|Serial unit keys | `domain.ts:785-806, 513-518` |
| 15 | ScrReports | S1 | Pareto double-counted jointly-observed Fails (R4) | fail rows keyed `PO\|Serial\|R{n}`; `Cnt = CountRows(Distinct(G, UnitRound))` | `domain.ts:706-731` |
| 16 | ScrReports | S2 | Pareto header showed bar count not fail total (R9) | `Sum(colReptTop, Cnt)` | `App.tsx:5309` |
| 17 | ScrTemplates | S1 | Reactivate skipped all publish validation (T1) | reactivate branch now runs the same three `validateTemplateForPublish` guards | `store.tsx:2291-2295` |
| 18 | ScrTemplates | S1 | Duplicate point-code check disabled on edit (T2) | check runs always, excluding self | `store.tsx:2211-2224` |
| 19 | ScrAdmin | S1 | Role change allowed while the Supervisor holds unsigned approvals (A1) | pending-approval guard added with the verbatim refusal | `store.tsx:1863-1874` |
| 20 | ScrAdmin | S1 | Line/Shift duplicate-code check disabled on edit (A2) | check runs always, excluding self | `store.tsx:2059-2071` |
| 21 | ScrAdmin | S1 | Catalog rename orphaned assigned users (A3) | rename cascades via `UpdateIf('User Profiles', …)` for lines and shifts | `store.tsx:2078-2088, 2156-2166` |
| 22 | ScrAdmin | S2 | Per-point photo cap control maxed at 3 vs documented 1-6 (A4) | control `Max: =6` | `store.tsx:99-100` |
| 23 | ScrNew+ScrQaQueue | S2 | `Pad2` truncated quantities ≥100 to two digits (F14) | progress/target counters use `Text()` | `App.tsx:3207-3246` |
| 24 | ScrNew+ScrQaQueue | S2 | Draft-not-found refusal written to a step-3-only label — unreachable (F7) | message also raised as an error Notify | `App.tsx:2831-2837` |

**2026-08-30 — ScrNotifications toolbar, web-parity pass (design axis).** The two grey/navy
filter buttons and the full-width type dropdown were replaced by the web `.segmented` toggle
(`clrCanvas` track with 1-px border, 30-px segments `Tất cả n` / `Chưa đọc n` — active = white
with a light shadow and navy text, count in muted; tapping either label switches `locUnreadOnly`)
and the compact `.notification-type-filter` (`Loại thông báo` caption + 250-px, 38-px outline
dropdown) laid out space-between in a 20-px-padded surface bar; `Đánh dấu tất cả đã đọc` is the
ghost button. Script: `patch_c9_notif.py`.

**2026-08-30 — ScrApproval, web-parity pass (design axis).** Rebuilt to `App.tsx:4470-4700`
(`.approval-layout` 240 | 1fr | 270, stacked under 1132): ghost `↺ Lịch sử xác nhận`; queue panel
= `Chờ xác nhận` + navy count pill, 58-px rows (serial bold / `kind · code · Rn` micro) with a top
rule, 3-px navy left accent + `clrSelected` fill on the active row, hover overlay, the duplicated
`lblApprQueueRowText_1` removed; detail panel = `.approval-title` (navy kicker `OPERATOR INSPECTION`,
serial `fntH2`, `code · type · Rn`, warn pill `Chờ bạn xác nhận`), 3-column
`.confirmation-product-context` grid (uppercase micro labels, 1-px rules between columns, 9 cells),
`.inspector-confirmation` strip (4-px success rule, `clrNavy50`, `Người kiểm tra đã xác nhận`,
name · time, kind on the right) with the live-only `Xem chữ ký →` toggle kept beneath it,
`Nội dung phiếu {kind}` review cards (`clrCanvas` header, 30-px `clrSelected` number chip, nameVi
bold / `code · nameEn`, PASS / FAIL / CHƯA CÓ in success / danger; Fail rows get a danger border
and a note + `Ảnh Fail · n ảnh` block), `.product-overview-photos` box (icon tile, title + caption,
`n ảnh`, 88-px thumbnails or the empty note); decision panel = 4-px navy top rule, `PHIẾU {KIND}`
kicker, `Xác nhận phiếu`, muted statement, full-width success `✎ Xác nhận`, micro disclaimer, alert.
Script: `patch_c8_approval.py`. **The live session had again lost every unsaved push** (only the
saved hamburger + a few `DropShadow None` edits survived) — the whole C0–C8 stack was re-applied.

**2026-08-30 — ScrReports, web-parity pass (design axis).** Everything below the filter bar
rendered as one blank block in Studio: the five chart panels sat in a `LayoutWrap` container
with no `Width` (flexible children collapse once a wrap actually happens) and the product-mix /
status-stack segments used formula `FillPortions` (zero-width bug). Rebuilt to `App.tsx:5217-5460`:
KPI cards are `.stat-card` (3-px tone rule on top, muted label, `fntH1` value, `fntLabel` note,
34-px tone dot bottom-right; 4 / 2 / 1 per row at 1132 / 640), chart panels are `.panel` with a
68-px `panel-head` (h2 + uppercase caption, legend / `n lỗi` / `n phiếu` accessory on the right)
and explicit widths from the 12-column grid (trend 8 + mix 4, pareto 6 + line 6, status 12;
stacked under 1132). Trend = navy columns on a baseline with a 100…0 % axis; mix = total +
pill stack bar + dot / name / % / count legend; pareto = card rows with red rank chip, share
label and 7-px track; line = grouped Fail / NG columns per line with code + name; status = 18-px
stack bar + 5-column legend cells (swatch, label, %, count). Script: `patch_c7_reports.py`.

**2026-08-30 — ScrNew / ScrQaQueue step 2, web-parity pass (design axis).** The
"Tiếp tục đơn hàng {type}" step was rebuilt to match `App.tsx:2549-2635` (`.order-session-step`):
the page head gains a ghost `← Chọn loại khác` back link (`btn{P}Back`, above the eyebrow;
the old secondary `btn{P}PickOther` and the `Hủy` button are hidden on this step), the eyebrow
reads `… · BƯỚC 2` and the primary button `+ Tạo đơn hàng {type}`; `con{P}Step2` is now a
bordered `clrSurface` panel with a 68-px panel head (h2 `Công việc đang làm` + uppercase caption,
search input right-aligned at 390 px / 260 px under 900) and a 1-px divider; each session is an
`.order-session-card` (1-px `clrBorder`, `radMd`, 4-px `clrNavy700` left accent
`rec{P}SessionAccent`), main row = kicker `fntMicro` uppercase `clrAccentStrong` / PO `fntH3`
Bold / meta `fntLabel` muted / drafts link as a bold accent `ModernText`, a 130-px progress cell
behind a 1-px left rule (`fntH3` count + `sản phẩm` / `mẫu QA` caption) and the 210-px primary
`Nhập Serial tiếp theo →`; `TemplateSize` 124 (wrapping to a second line under 900). Script:
`patch_c6_sessions.py`.

**2026-08-30 — ScrQmDashboard, web-parity pass (design axis).** The `"Hồ sơ gần đây"`
audit trail was rebuilt to match `App.tsx:1714-1771`: blank cells fixed (conditional
`FillPortions` rendered columns at zero width — now constants, header = row, columns
dropped at 1132 / 640 instead of reflowing); status is `ModernText` pills with
`ToneFill`/`ToneText` (the S3 "only `FontColor` set" theme below is closed for this
screen) including the counterpart-aware `Supervisor n/2` chip from a flattened `Items`;
single panel border (no card-inside-card); `rec{P}RowLine` dividers and the
`rec{P}RowHover` overlay (row tints on hover, opens on click, not a tab stop); panel head
split into two `ModernText` (the `Char(10)` item below is closed for this screen). The
filter bar height is now exact — `FilterBarH()` with every cell at `szFilterCell` and the
clear button in its own cell (the last row had been clipped: bar padding omitted, search
cell 280 wide). The page-head no-border rule is now explicit on `con{P}Head`
(`BorderStyle.None`, `BorderThickness 0`, `DropShadow.None`, no `Fill`). Rules recorded
in `04-design-system/02-component-patterns.md` §3/§5/§7/§8 and
`01-parity-matrix.md` rows 11–14; the other screens are a sweep item.

## Open findings (recorded, next runs)

**S2 — behaviour/usability (highest first):**
ScrQmDashboard scope excludes drafts (three filter options + three chips permanently
empty) and its KPI tiles 2/3 measure different things than the mockup; the QM
*Chờ phiếu đối ứng* tile is absent (the QM-side FR-12 figure, `App.tsx:1684-1693`);
Dashboard `conDashStat5` approximates awaiting-counterpart with Submitted+approver
(needs a precomputed pair flag to match `findInspectionsAwaitingCounterpart` exactly);
Dashboard `locStat3` NG ownership model differs from `canViewNgCase`; ScrApproval
deep-link to a non-queue record renders blank panes, Fail evidence shown as a count
without thumbnails; ScrHistory search omits `bvnv2_inspectionno`, deep-linked detail
renders stale; editors: submit proceeds when the pre-save failed, no save-on-navigate
flush, `gblPersistenceError` never set (dead safety gates), no `syncstatus` upload gate,
only 3 photo slots vs cap 6, ScrInspection gallery height math (hidden nested scroll),
QA sampling PO-scoped in the editor, mismatch-blind post-submit message + unfiltered
counterpart lookup; wizard: guard order/scope nuances (F5), draft edit persists only the
serial (F6), no Part picker datalist (F10), scanner is decorative (F11), no
create-failure IfError path (F12), draft list collapses to `First()` (F13); Reports
chart bases (trend/mix/line/status) still row-scoped with 400/500 hard caps and the
Draft filter option dead; Templates action-level Draft-only guards live only in
`Visible` (T3) and version-copy source has no fallback (T4); Admin lock guards not
verbatim, deactivate count ignores locked users, grandfathered Line/Shift edit blocked.

**S3/S4 — recorded, not fixed (56 + 38 rows across the five audit reports; themes):**
"ký→xác nhận" sweep on ScrHistory (6 strings), ScrAdmin transfer panel (6) and ScrNg
waiting note; status-chip tone ramp (only `FontColor` set — `ToneFill`/`ToneBorder`
unused, four-part ramp rule); counterpart-aware `n/2` supervisor progress chips;
QmDash `Char(10)`-collapsed panel heads; export dialogs lack CSV quoting/escaping and
ICT timezone day-bucketing; catalog/email normalization on save; version auto-suggest,
`Max(no)+1` numbering, illustration URL field vs file picker; login polish (Enter to
submit, collapsible quick-login, avatar rows); assorted extra toasts the mockup lacks.
Step-counter copy (`BƯỚC 1/3…3/3` vs the mockup's inconsistent `BƯỚC 1/2/2-3`) is held
as a **question** — the mockup's step-3 label "BƯỚC 2/3" looks like a mockup defect.

## Severity counts (post-fix)

| Screen | S1 open | S2 open | S3 open | S4 open |
| --- | --- | --- | --- | --- |
| ScrLogin | 0 | 0 | 1 | 3 |
| ScrDashboard | 0 | 2 | 6 | 2 |
| ScrQmDashboard | 0 | 4 | 4 | 4 |
| ScrNotifications | 0 | 0 | 1 | 4 |
| ScrNew / ScrQaQueue | 0 | 8 | 8 | 3 |
| ScrInspection / ScrQaInspection | 0 | 10 | 9 | 4 |
| ScrApproval | 0 | 2 | 3 | 6 |
| ScrHistory | 0 | 1 | 5 | 4 |
| ScrNg | 0 | 0 | 4 | 3 |
| ScrReports | 0 | 5 | 6 | 1 |
| ScrTemplates | 0 | 2 | 4 | 2 |
| ScrAdmin | 0 | 3 | 5 | 1 |
| **Total** | **0** | **37** | **56** | **37** |

## Verification

1. `compile_canvas`: pass — 0 errors, 13 baseline delegation warnings (pre-existing).
2. All 14 screens audited; every screen has rows (findings or verified-faithful passes —
   ScrLogin auth order, Templates publish guards, Admin form guards, Approval queue
   filter, Ng both-signature gate, Notifications scope/sort all verified verbatim).
3. **Zero S1 findings remain open.**
4. Responsive gate: not fully re-walked this run; two S2 gate items recorded
   (ScrReports chart-grid portions, ScrApproval queue strip) plus the topbar
   LayoutWrap question; no fix in this run touched layout geometry.
5. No hex literal; RGBA limited to the three sanctioned tints (re-verified Run 3).
6. Control naming unique app-wide (compiler-enforced, passes).
7. Vietnamese strings: 20+ spot-checks byte-verbatim; all newly added guard strings are
   verbatim from `store.tsx`/`domain.ts`/`App.tsx`; remaining divergences are S3-ledgered.
8. Anti-patterns: none ported; one hidden nested-scroll defect found and ledgered
   (ScrInspection gallery height, S2 open); dialog-internal scrollers noted (S4).
9. Stale doc citations corrected in the header note above.
10. `npm test`: pass, `src/` untouched.
