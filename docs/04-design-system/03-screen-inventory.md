# Design System — Screen Inventory

The visual layer of each route: layout skeleton, patterns used, reflow behaviour, role
variants, and the Canvas screen name and control-name prefix it should be built under.

Routes, role access tables and the navigation guard are already documented in
[../03-app-logic/01-navigation-and-routing.md](../03-app-logic/01-navigation-and-routing.md).
That document is authoritative for *what is reachable*; this one covers *what it looks
like*. Patterns referenced by name are defined in
[02-component-patterns.md](02-component-patterns.md).

Screenshots of seven of these screens are in `audit-screens/`.

## Component map

| `App.tsx` | Component | Route |
| --- | --- | --- |
| `:1000` | `Login` | — (pre-auth) |
| `:1101` | `Shell` | all |
| `:836` | `ProfileModal` | modal |
| `:1353` | `NotificationsPage` | `notifications` |
| `:1459` | `QualityManagerDashboard` | `dashboard` (Quality Manager) |
| `:1839` | `Dashboard` | `dashboard` (all other roles) |
| `:2054` | `DashboardInsights` | within `dashboard` |
| `:2423` | `ProductTypeStep` | `new` / `qa-queue` step 1 |
| `:2514` | `OrderSessionStep` | step 2 |
| `:2653` | `NewInspection` | step 3 |
| `:3307` | `ChecklistEditor` | shared |
| `:3451` | `InspectionWorkspace` | `inspection` |
| `:3822` | `QaInspection` | `qa-inspection` |
| `:4187` | `NgCases` | `ng` |
| `:4359` | `SupervisorConfirmation` | `approval` |
| `:4642` | `History` | `history` |
| `:4923` | `Reports` | `reports` |
| `:5463` | `Templates` | `templates` |
| `:6518` | `Admin` | `admin` |
| `:7122` | `SessionRoot` | root |

## Two structural decisions to make before building

**1. `dashboard` is two different components.** `QualityManagerDashboard` (`:1459`) and
`Dashboard` (`:1839`) share a route but share almost no layout — the QM version is an
audit overview, the other is a role-adaptive work queue.

*Recommendation: two Canvas screens.* Route the Quality Manager to `ScrQmDashboard` and
everyone else to `ScrDashboard` from `App.StartScreen`. One screen with two mutually
exclusive containers would double the control count on a screen that already carries the
heaviest formulas in the app, and Canvas evaluates hidden containers' formulas anyway.

**2. `NewInspection` (`:2653`) serves both `new` and `qa-queue`** via a `kind` prop, as do
the two steps before it.

*Recommendation: one shared three-step flow, `kind` held in an app variable.* The screens
are genuinely identical apart from which record they create and which sampling rule
applies — the mockup proves it by using one component. Two Canvas screens here would be a
copy-paste pair that drifts. The same argument applies to `ChecklistEditor`, which the
root `README.md:60-67` already designates a single component-library component.

This gives **13 Canvas screens** from 12 routes.

## Navigation — identical on every screen

From `navByRole` (`src/App.tsx:961-968`). Items appear in exactly this order, and no
screen may add, remove or reorder one:

| Role | Nav items, in order | Lands on |
| --- | --- | --- |
| Operator | Tổng quan · Kiểm tra · Lịch sử | `dashboard` |
| QA | Tổng quan · Kiểm tra QA · Lịch sử | `dashboard` |
| Supervisor Operator | Tổng quan · Xác nhận phiếu · Thông báo · Lịch sử | `dashboard` |
| Supervisor QA | Tổng quan · Xác nhận phiếu · Thông báo · Lịch sử | `dashboard` |
| Quality Manager | Tổng quan · Báo cáo | `dashboard` |
| Administrator | Mẫu checklist · Quản trị | `templates` |

`inspection`, `qa-inspection` and `ng` are reachable but never in the menu: an editor is
meaningless without a record, and NG work is entered from the context that raised it. The
editors highlight their parent menu entry — `inspection` highlights *Kiểm tra*,
`qa-inspection` highlights *Kiểm tra QA*.

Use `ModernButton` rows for this cross-screen navigation. Reserve `ModernTabList` for
panels **within** one screen (Admin's four tabs, the notification read/unread filter).

## Screen prefixes

Control names are unique across the entire app, not per screen — the compiler rejects a
second `NavBar` with *"An entity with name '…' already exists"*. Every control is named
with its control-type abbreviation followed by the screen's prefix, e.g. `conDashNav`,
`btnApprSign`, `galHistRows`.

| Canvas screen | Prefix | Route |
| --- | --- | --- |
| `Screen1` (landing) | `Dash` | `dashboard` |
| `ScrQmDashboard` | `QmDash` | `dashboard` (QM) |
| `ScrProductType` | `PType` | `new` / `qa-queue` step 1 |
| `ScrOrderSession` | `OrdSess` | step 2 |
| `ScrNewInspection` | `NewIns` | step 3 |
| `ScrInspection` | `InsEdit` | `inspection` |
| `ScrQaInspection` | `QaEdit` | `qa-inspection` |
| `ScrNgCases` | `Ng` | `ng` |
| `ScrApproval` | `Appr` | `approval` |
| `ScrNotifications` | `Notif` | `notifications` |
| `ScrHistory` | `Hist` | `history` |
| `ScrReports` | `Rpt` | `reports` |
| `ScrTemplates` | `Tpl` | `templates` |
| `ScrAdmin` | `Admin` | `admin` |

`Screen1` keeps its name in CREATE mode and is the landing screen; `App.StartScreen`
resolves to it. Never navigate from `App.OnStart` or from the start screen's `OnVisible`.

## Global reflow

**Every screen below is responsive at all four size tiers — this is a requirement, not a
per-screen judgement.** [04-responsive-rules.md](04-responsive-rules.md) is normative: §6
gives the required per-pattern behaviour at each tier, §7 specifies the navigation drawer
that every screen carries, and §11 is the completion gate. The
per-screen notes here say what is specific to that screen; they do not replace it.

Six desktop-first breakpoints — **1180 / 900 / 760 / 640 / 560 / 500**. In Canvas these
become width comparisons evaluated from the current width, **not** variables set in
`OnVisible`:

```powerfx
// App.Formulas
bpWide    = 1180;   // multi-column layouts collapse below this
bpDrawer  =  900;   // sidebar becomes a drawer
bpStack   =  760;   // side panels stack under main content
bpCompact =  640;   // dense controls go full-width
```

A layout property reads `Parent.Width < bpStack`, which re-evaluates on resize. An
`OnVisible` variable does not, and the screen will be wrong the moment the window changes
or the device rotates.

**Below 900px the sidebar becomes a drawer** on every screen. That is the one reflow rule
that is global rather than per-screen.

Per-screen reasoning comments exist at `src/styles.css:4049`, `:4065`, `:4135` and
`:4204`; the most consequential is quoted under `approval` below.

---

## `dashboard` — `Dashboard` (`src/App.tsx:1807`)

Role-adaptive work queue. Prefix `Dash`.

```text
PageHead                      greeting, e.g. "Chào Quân, bắt đầu ca làm việc."
.stats-grid                   4 × Stat tiles, all clickable
DashboardInsights (:2054)
├── "Phân bổ trạng thái"      status distribution bars
├── "Tiến độ theo Production Order"
├── "Chỉ tiêu lấy mẫu theo PO"
├── "Hàng chờ Supervisor"
└── "Tình trạng cấu hình hệ thống"
.panel "Công việc gần đây"    table → Gallery
```

**Layouts.** `.stats-grid` is `repeat(4, minmax(0, 1fr))` with `spc16` gap;
`.dashboard-grid` is a single `minmax(0, 1fr)` column with `spc20` gap.

**Patterns.** `Stat` tiles (§4 accent bar, 3px top, tone-coloured), status distribution
bars (§12), the two-line cell table (§8), `Empty`.

**Role variants.** The four tiles change per role — Operator sees *Bản nháp* / *Chờ
Supervisor* / *NG đang mở* / *Shipment OK*; a Supervisor sees *Chờ xác nhận* in place of *Bản
nháp*. The greeting uses the signed-in user's given name.

**Reflow.** The 4-up stats grid must wrap. Set `LayoutWrap: =true` on the container, or
drive `LayoutDirection` from `bpStack`. A four-column row that never wraps is the single
most common defect in generated Canvas apps and it is invisible at the width you
authored at.

**Canvas notes.** Every `Stat` tile is a navigation entry point, so each needs a real
`OnSelect` and a visible affordance — the mockup uses `.stat-card-action` with a `→` dot
(a real element, not `::after`). The root container needs
`LayoutOverflowY: =LayoutOverflow.Scroll`; this screen is well over a viewport tall.

## `dashboard` (QM) — `QualityManagerDashboard` (`src/App.tsx:1430`)

Eyebrow `"QUALITY MANAGER · AUDIT"`, title `"Tổng quan chất lượng · {currentUser.name}"`
(`src/App.tsx:1588`). Prefix `QmDash`. Screenshot:
`audit-screens/quality-manager-report.png`.

```text
PageHead                      head action "Mở báo cáo" → reports
.qm-filterbar                 panel; grid repeat(6, minmax(120px,1fr)) auto — §7 filter bar
.qm-stats
.qm-dashboard-grid            1.7fr | minmax(320px, 0.8fr)
├── .panel "Hồ sơ gần đây"    Audit trail · chỉ đọc — table → Gallery (the reference table, §8)
└── aside.panel "Chất lượng theo loại"
    ├── .qm-product-row × 3
    ├── .qm-status-summary    "Trạng thái hồ sơ"
    └── .qm-audit-note        "Phạm vi quyền" (src/App.tsx:1812)
```

**Patterns.** Stat tiles, the filter bar (§7 — height from `FilterBarH()`), status
distribution, the two-line cell table with workflow chips and row hover (§5, §8).

**Reflow.** `.qm-filterbar` drops from 6 to 3 columns below 1180, 2 below 900, 1 below
760. `.qm-dashboard-grid` collapses to one column below 1180 (`src/styles.css:4035-4039`).
The 320px minimum on the right column is a hard floor: below it the status panel's labels
wrap mid-word.

## `new` / `qa-queue` step 1 — `ProductTypeStep` (`src/App.tsx:2404`)

Title `"Chọn loại sản phẩm kiểm tra"`, eyebrow includes the step counter, e.g.
`"OPERATOR · BƯỚC 2/3"`. Prefix `PType`. Screenshot:
`audit-screens/operator-product-type.png`.

```text
PageHead
.product-type-grid            repeat(3, minmax(0,1fr)), gap spc16, padding spc32 0
└── 3 × button.type-gearbox|motor|gearmotor
    ├── .product-type-code    54 × 54
    ├── name
    └── description
```

**The only consumer of the `--type-*` scoped tokens.** Use `TypeColor()`, `TypeSoft()`
and `TypeBorder()` from [01-design-tokens.md](01-design-tokens.md) §7.

**Patterns.** `radLg` (12) — the only place it is used. `--shd-md` at rest and on hover,
with a `translateY(-4px)` lift that does not port.

**Reflow.** Three columns → one below `bpStack`. These are large touch targets by design;
do not shrink them to fit three across on a phone.

**Canvas.** `ModernCard` with `OnSelect`, or `ModernButton` with a nested layout. Prefer
`ModernCard` — this is a record selection, and it needs `Image: =Blank()` set explicitly.

## `new` / `qa-queue` step 2 — `OrderSessionStep` (`src/App.tsx:2495`)

`"Công việc đang làm"` — resume an open order session, open its draft, or start a new
order. Prefix `OrdSess`. Screenshot: `audit-screens/operator-restored-draft.png`.

**Patterns.** `.order-session-card` with a left accent rule, `.hero-strip`,
`.expired-draft-panel`, `Quick` rows, `Empty`.

**Canvas.** The resume path is the highest-value interaction in the app — an operator
mid-order must land back exactly where they were, with the header snapshot intact. Make
the resume affordance a full-width `ModernButton` inside each session card, not a `→`
link in a corner.

## `new` / `qa-queue` step 3 — `NewInspection` (`src/App.tsx:2636`)

Header form: Production Order, Part No., Quantity, customer, Serial. One component for
both Operator and QA via `kind`. Prefix `NewIns`. Screenshot:
`audit-screens/qa-new-inspection-form.png`.

```text
PageHead
.qa-entry-layout              1.6fr | minmax(280px, 0.7fr)
├── .form-panel
│   ├── .po-combobox + .po-suggestions
│   ├── .form-grid            2 columns
│   └── .serial-input-row     input + .btn.scan
└── side panel: order context, sampling target
```

**Patterns.** `Field` (§7), `.po-combobox` → `ModernCombobox` (the one justified use of a
searchable control), `.serial-input-row` with a trailing scan button, `InfoRow`.

**Reflow.** Two columns → one below `bpStack`; `.form-grid` → one column below
`bpCompact`.

**Canvas.** Part No., Quantity and customer are **inherited and locked** once any
inspection exists for that PO. Bind `DisplayMode` to that condition rather than hiding the
fields — a locked-but-visible field tells the operator why they cannot type; a hidden one
does not. `.locked-note` carries that explanation in the mockup.

## `inspection` — `InspectionWorkspace` (`src/App.tsx:3458`)

Operator checklist workspace. Prefix `InsEdit`.

```text
.product-banner               left accent rule, PO / Part / Serial
.workspace-layout             minmax(0,1fr) | 280px
├── ChecklistEditor (:3307)
│   ├── .list-toolbar         progress, filters
│   ├── .check-item × N       see §6
│   └── ProductOverviewPhotos
└── .panel "Tóm tắt phiếu"    sticky, sign & submit
```

**Patterns.** The checklist row (§6) is the whole screen. `PhotoCapture` (§10),
`ConfirmSignoffModal` (§11), `.alert` on validation failure.

**Reflow.** The 280px summary panel stacks **below** the editor under `bpStack`, not
above — the operator's primary task is the list. Result buttons go `flex: 1` below
`bpCompact`.

**Canvas.** This is the screen where the nested-scroll prohibition bites
(`src/styles.css:2704-2707`). The point list is a `Gallery`; the screen root is the only
scroll container. Do not put the Gallery inside another scrolling container.

`TemplateSize` must fit a `Fail` row with note and photos, not a collapsed `Pass` row.

The sticky summary panel has no Canvas equivalent as `position: sticky`. Either pin it as
a fixed-position container at the screen root (desktop) or let it flow at the bottom
(narrow) — decided by `bpStack`.

## `qa-inspection` — `QaInspection` (`src/App.tsx:3826`)

QA workspace plus cross-check outcome. Prefix `QaEdit`.

```text
.product-banner
.qa-layout                    minmax(0,1fr) | 280px
├── ChecklistEditor
└── .panel "Tiến độ phiếu QA"
.cross-result                 cross-check outcome, after both submitted
```

Identical to `inspection` apart from the sampling context and `.cross-result`. Reuse the
same component-library checklist component.

**Canvas.** `.cross-result` appears only once both records are submitted. Bind `Visible`
to `bvnv2_crosscheckat` being present, not to a local variable — the counterpart may be
submitted by another user while this screen is open.

## `ng` — `NgCases` (`src/App.tsx:4189`)

Eyebrow `"NON-CONFORMITY"`. Prefix `Ng`.

```text
PageHead
.ng-grid                      repeat(2, minmax(0,1fr))
└── .ng-card × N
    ├── .ng-state.open|.resolved
    ├── cause, affected points
    ├── Operator / QA re-inspection progress
    └── "start round N+1" action
```

**Patterns.** Cards, status chips, `Progress`, `Empty`.

**Reflow.** Two columns → one below `bpStack`.

**Canvas.** An NG case is invisible until **both** Supervisors have signed the records of
that round. Enforce that in the data source filter, not only in `Visible` — a hidden
control still fetches, and a Supervisor must not be able to read an NG case through a
deep link before it opens.

## `approval` — `SupervisorConfirmation` (`src/App.tsx:4361`)

Eyebrow `"SUPERVISOR"`, title `"Xác nhận phiếu kiểm tra"`. Prefix `Appr`. Screenshots:
`audit-screens/supervisor-operator-dashboard.png`,
`audit-screens/supervisor-qa-queue-after-sign.png`.

```text
PageHead
.approval-layout              240px | minmax(0,1fr) | 270px
├── .approval-queue           pending records
├── .approval-detail          .supervisor-review-list
└── .decision-panel           sign
```

**The three-pane layout is the hardest reflow in the app**, and `src/styles.css:4135-4138`
records the decision:

> *"…một phiếu và hết đường chuyển sang phiếu khác — mà Supervisor là người dùng tablet
> chính. Chuyển thành dải ngang cuộn được, cao một dòng. Sang Canvas đây là một horizontal
> gallery."*

Below the breakpoint the queue becomes a **one-line-tall horizontal scrolling strip**, so
the Supervisor can still move between records. Build it as a horizontal `Gallery`, exactly
as the comment says.

**Patterns.** Three-pane grid, `SupervisorConfirmStatus`, `ConfirmSignoffModal` (§11),
`.inspector-confirmation` strip, `InfoRow`, `PendingApprovalTransfers`.

**Canvas.** A Supervisor confirmation certifies *the inspector did the work* — it is not a
quality approval, and the UI copy must not imply otherwise. There is no Approve/Reject
pair here; there is one confirm action plus a transfer path. Do not synthesise a Reject
button to satisfy a generic review-queue pattern.

## `notifications` — `NotificationsPage` (`src/App.tsx:1306`)

Eyebrow `"WORKFLOW INBOX"`, title `"Thông báo nghiệp vụ"`. Prefix `Notif`.

```text
PageHead
.segmented                    read / unread filter
type <select>
list
└── .notification-item[.unread]
    ├── <i> severity dot      real element, not ::after
    ├── title + message
    └── time
```

**Patterns.** `.segmented` → `ModernTabList`, severity dots from
`notificationSeverity` (`src/notifications.ts:17-23`), `Empty`.

**Severity → colour**, canonical mapping:

| Severity | Token | Types |
| --- | --- | --- |
| `info` | `clrAccent` | — |
| `warning` | `clrWarning` | `SupervisorConfirmationRequested`, `ReinspectionRequested` |
| `critical` | `clrDanger` | `SupervisorConfirmationOverdue`, `NgOpened` |
| `success` | `clrSuccess` | `ShipmentOK` |

**Canvas.** Each notification carries a `bvnv2_target` choice that names the destination
screen. It is navigation only — the record itself is in `bvnv2_inspectionid` or
`bvnv2_ngcaseid` (`src/dataverse.ts:141-155`). Navigate on `target`, fetch on the lookup;
do not try to derive one from the other.

The bell in the topbar shows an unread count and opens `.notification-pop`, a floating
panel at `--shd-lg`. That is a separate overlay container on every screen — give it the
screen's own prefix, per the unique-name rule.

## `history` — `History` (`src/App.tsx:4637`)

Eyebrow `"TRACEABILITY"` (inspector) / `"CONFIRMATION AUDIT"` (supervisor). Prefix `Hist`.

```text
PageHead
.labeled-filterbar            date range, Part No., type, line, status, search
.table-wrap                   read-only rows
CSV export action
```

**Two modes on one route.** Inspectors see `"Lịch sử kiểm tra"`; Supervisors see
`"Lịch sử xác nhận phiếu"` with a different column set. One Canvas screen with a
role-driven column set is correct here — unlike `dashboard`, the layout is genuinely the
same.

**Patterns.** Filter bar (§7), two-line cell table (§8), `.row-link` `"Mở →"`, `Empty`.

**Canvas — the delegation screen.** This is the largest table in the app and the one most
likely to exceed the delegation limit. Search must use `StartsWith` on the normalised
columns (`bvnv2_ponumbernorm`, `bvnv2_unitserialnorm`, `bvnv2_partidnorm`,
`bvnv2_partdescriptionnorm`), never a concatenate-and-`Contains`. See
[../05-power-platform/02-dataverse-binding.md](../05-power-platform/02-dataverse-binding.md)
§Delegation — getting this wrong returns **silently incomplete** results.

The `history-filter:` deep-link presets (`src/App.tsx:87-97`) arrive from dashboard tiles
and notifications. Carry them as a parameter on `Navigate()`.

## `reports` — `Reports` (`src/App.tsx:4911`)

Eyebrow `"QUALITY ANALYTICS"`. Prefix `Rpt`.

```text
PageHead                      "In / Lưu PDF", "Xuất Excel (CSV)"
.report-filterbar             date range, Part No., type, line, status
.stats-grid                   4 tiles
.report-grid                  repeat(12, minmax(0,1fr))
├── "Xu hướng chất lượng"     column trend
├── "Cơ cấu sản phẩm"         stacked share
├── "Top điểm phát sinh lỗi"  pareto
├── "Fail và NG theo Line"    grouped bars
└── "Trạng thái hồ sơ"        distribution
```

**A 12-column grid.** Chart panels span 4, 6 or 12 of it. In Canvas use `FillPortions` on
a wrapping horizontal AutoLayout container — 12ths map to portions directly (a 4-wide
panel is `FillPortions: =4` among 12).

**Patterns.** All five chart substitutes (§12). Series colours are fixed at three:
`clrNavy700`, `clrSuccess`, `clrWarning`.

**Print.** `@media print` (`src/styles.css:5305-5325`) hides chrome and forces
`.report-grid` to two columns. Canvas has no print stylesheet — the `"In / Lưu PDF"`
action needs a Power Automate flow. See
[../05-power-platform/04-power-automate-guide.md](../05-power-platform/04-power-automate-guide.md)
§Export.

## `templates` — `Templates` (`src/App.tsx:5451`)

Eyebrow `"CHECKLIST ADMINISTRATION"`, title `"Quản lý mẫu checklist"`. Prefix `Tpl`.
Administrator landing screen.

```text
PageHead
.template-selector            buttons, 3px top rule per product type
.template-layout              minmax(0,1fr) | 280px
├── "Cấu trúc mẫu"            item editor
└── "Lịch sử phiên bản"       .version timeline
```

**Patterns.** `.template-selector` variant theming (see the defect note in
[01-design-tokens.md](01-design-tokens.md) §7), `.version-draft` / `.version-archived` /
`.version-retired` chips, publish/archive actions.

**Canvas.** Publishing is a state transition with validation
(`validateTemplateForPublish`). It must be a bound mutation with a visible receipt — the
new version's status chip changing to *Active* in place, not a toast.

**The app never hard-codes 16 points.** It reads the active template's point count. Keep
that: no formula may assume `CountRows(...) = 16`.

## `admin` — `Admin` (`src/App.tsx:6506`)

Eyebrow `"SYSTEM ADMINISTRATION"`, title `"Người dùng, vai trò & cấu hình"`. Prefix
`Admin`.

```text
PageHead
.tabs                         4 tabs, 3px bottom rule on .active
├── "Người dùng nội bộ"       UserDetailsFields (:6030)
├── "Danh mục Line"           AssignmentCatalogManager (:6177)
├── "Danh mục Shift"          AssignmentCatalogManager
└── "Cấu hình"                sampling rate, evidence limits, escalation hours
PendingApprovalTransfers (:6480)
```

**Patterns.** `.tabs` → `ModernTabList` (in-screen panels, correct use). Catalog CRUD
tables. `.admin-system-overview`.

**Canvas.** Catalogue rows are **deactivated, never deleted** — `statecode` 0/1, surfaced
as an Active/Inactive toggle with a restore path. There is no delete affordance anywhere
in this app; do not add one.

The four tabs each hold a full CRUD surface, so this screen carries a lot of controls.
If it exceeds a comfortable control count, split *Cấu hình* into its own screen rather
than trimming the CRUD paths — configuration is read far more often than edited.

## `Login` (`src/App.tsx:953`)

Pre-auth. Not in the route union.

```text
.login-page
└── .login-card               --shd-md
    ├── BVN brand mark
    ├── "Tài khoản nội bộ" / "Mật khẩu"
    ├── "Đăng nhập"
    └── .quick-login          6 demo accounts, --shd-md dropdown
```

**Canvas.** There is no login screen in a Canvas App — the user is already authenticated
by the platform, and `User()` gives identity. This screen becomes a **role resolution**
step: look up the signed-in user's `bvnv2_userprofile` row by email, read
`bvnv2_role`, and route to `defaultRouteByRole`. If no profile row exists, show a blocked
state rather than defaulting to Operator.

The six demo accounts (`OP001`, `QA001`, `SUP001`, `SUPQA001`, `QM001`, `ADM001`) are seed
data for testing, not a feature to port.

## `Shell` (`src/App.tsx:1054`) and `SessionRoot` (`:7122`)

`Shell` is the app frame — topbar, role-filtered sidebar, notification bell and popover,
profile button, and the global persistence and autosave alert banners.

`SessionRoot` keys `Shell` by `` `${user.id}-${user.role}` ``, so switching identity or
role tears down all screen state rather than leaking one user's draft into the next
session.

**Canvas.** There is no shell component; the frame is repeated per screen. That is exactly
why the nav block must be verified app-wide — each screen carries its own copy under its
own prefix, and nothing but review stops one from drifting.

The re-key behaviour has no equivalent either. Role changes mid-session are rare, but if
one happens, clear every context variable explicitly on the next `OnVisible`. Do not
assume state resets.
