# Extract design + Canvas App authoring guidelines from this codebase

You are documenting the visual and implementation layer of the **BVN Online Checklist
16 Point** mockup so that a later `/canvas-apps:canvas-app` run can rebuild it as a
Power Apps Canvas App without inventing a design.

## Ground rules

1. **The code is the source of truth.** Where this prompt and `src/` disagree, the code
   wins. Never invent a token, a colour, a status value, a label, or a control mapping.
2. **Cite `file.ts:line`** for every non-obvious rule, matching the existing convention in
   `docs/00-conventions.md` §5.
3. **Vietnamese user-facing strings are quoted verbatim** — they are part of the
   specification. Surrounding prose is English. Same rule as the rest of `docs/`.
4. **Do not re-document what `docs/` already covers.** Business processes, the `bvnv2_*`
   data model, domain rules, RBAC, notifications, persistence, routing, the state machine
   and metrics are already written. Link to them; do not restate them.
5. **Every colour is emitted twice** — as the source hex and as the Power Fx
   `RGBA(r, g, b, 1)` literal. The Canvas planner needs `RGBA()`; a hex string is unusable.
6. **Read before you write.** These files are large (`App.tsx` 7,138 lines,
   `styles.css` 5,325). Read them in ranges; do not guess from filenames.
7. If something is genuinely ambiguous, write `TODO(decide):` with the specific question
   rather than inventing an answer.
8. **`tools/docs/doc.css` is a different design system and is out of scope.** It styles the
   generated PDF documentation, not the app, and its palette deliberately does not match
   (`--navy: #0f2a4d`, `--accent: #0b6bcb`, `--ok: #127a4a`, pt-based scale, A4 print).
   Never merge its values into the app's tokens. The app's design system is `src/styles.css`
   and nothing else.

## What already exists

- `docs/00-conventions.md` — glossary, the six role names, notation rules.
- `docs/01-technical/` — architecture and layering, `bvnv2_*` data dictionary, domain
  rules reference, RBAC, notifications, persistence, testing, dev setup.
- `docs/02-business-processes/` — one document per persona plus the cross-check flow.
- `docs/03-app-logic/` — routing (`01-navigation-and-routing.md` already lists all 12
  routes and the role tables), state machine, sessions and sampling, checklist and
  evidence, cross-check engine, template versioning, admin, dashboards.

Read `docs/README.md` and `docs/00-conventions.md` first so your output matches the
house style, then read the specific documents you are about to reference.

## Deliverables

Create these files. Follow the numbering already in use (`01-technical/`,
`02-business-processes/`, `03-app-logic/`).

The second folder is named `05-power-platform/` rather than `05-canvas-app/` because it
covers Power Automate and Dataverse as well as the Canvas App. Add
`docs/05-power-platform/04-power-automate-guide.md` to the set below: flow vs plug-in vs
app, the flow inventory, evidence upload, reporting and export, platform limits, and the
migration order.

### `docs/04-design-system/01-design-tokens.md`

Source: `src/styles.css:1-80` (the `:root` block) and its grouping comments.

The token groups are **already annotated with their target Power Fx names** —
`(→ App.Formulas clr*)`, `(→ spc*)`, `(→ rad*)`, `(→ fnt*)`, `(→ sz*)`. Preserve that
mapping exactly; it is a decision already made, not yours to revise.

Produce one table per group with columns:
`CSS variable | Value | Power Fx name | RGBA() or number | Used for`

- Colours (`--clr-*`, 36 tokens): give `RGBA(r, g, b, 1)`. `--clr-overlay: #06152599`
  and `--clr-shadow: #00000055` carry alpha — convert the alpha byte to a 0–1 decimal
  and say so explicitly.
- Spacing (`--spc-*`): the 4/8/12/16/20/24/32/40/48 scale.
- Radii (`--rad-*`): note that `--rad-pill: 999px` has no Canvas equivalent on
  `ModernCard`'s single numeric `BorderRadius`; state the substitute.
- Font sizes (`--fnt-*`): 9/10/11/12/15/18/24/32.
- Structural sizes (`--sz-*`): sidebar 232, rail 78, topbar 68/60, input 46, touch 44.
  The comment says **GIỮ NGUYÊN GIÁ TRỊ** — carry that instruction forward as
  "these are fixed pixel values, not to be re-derived".

Then a **semantic role map**: for each of the four status families (neutral, success,
warning, danger) list the `-bg` / `-border` / `-text` / base ramp together, because that
4-part ramp is how they are consumed — every status chip, alert and result button uses it.
It is the single most reusable rule in the stylesheet; state it as a rule, not just a table.

Then **typography beyond size**. The scale is only half the story:

- Font stack is `Inter, "Segoe UI", Arial, sans-serif` (`src/styles.css:2`), but there is
  **no `@font-face` and no font link in `index.html`** — Inter is never actually loaded, so
  the app renders in Segoe UI on Windows. Record this as a fact and say what the Canvas
  build should do about it (Canvas has its own font list; name the closest available face).
- Weights in use are `700`, `750`, `800`, `850`, `900`. The non-standard `750` and `850`
  are a deliberate convention, not typos — but Canvas `FontWeight` is an enum
  (`Lighter`/`Normal`/`Semibold`/`Bold`), so give the collapse mapping explicitly.
- Line heights (`1.5`, `1.55`, `1.45`, `1.4`, `1.2`, `1.1`) and letter-spacing
  (`1–1.5px` on brand/kicker, `0.4–0.8px` on uppercase table headers) — note which of
  these Canvas cannot express at all.

Then a **shadows and elevation section**, and flag it as a gap. Shadows are the one part
of the system that was **never tokenized**: eight ad-hoc values across three different base
colours (`8,26,47`, `11,45,82`, `12,40,70`) — `.login-card:301`, `.quick-account-list:392`,
`.notification-pop:570`, `.modal:2578`, `.stat-card-action:hover:1006`,
`.product-type-grid > button:4848`/`:4863`, `.segmented button.active:715`. Propose a
`--shd-sm/md/lg` set that covers all eight, and map each to a Canvas `DropShadow` enum
value (`Semilight` / `Regular` / `Heavy`), which is the only elevation control Canvas has.
Also record the focus treatment: `outline: 2px solid var(--clr-focus); outline-offset: 2px`
globally at `src/styles.css:112-114`, and the input focus ring at `:351-352`.

Then **breakpoints and motion**:

- Six desktop-first `max-width` breakpoints — `1180px`, `900px`, `760px`, `640px`, `560px`,
  `500px` — plus a `@media print` block at `src/styles.css:5305-5325` that hides `.topbar`,
  `.sidebar`, `.head-actions`, `.btn` and forces `.report-grid` to two columns. The print
  block matters: the Reports screen has a `"In / Lưu PDF"` action.
- Motion is minimal by design: `0.15s ease` on form controls (`:94-98`), `160ms ease` on
  product-type cards, `.btn:active { transform: translateY(1px) }`, and **no keyframe
  animations anywhere**. Say what survives the port (almost nothing) and that this is
  intentional.

Note also the tokens that are **declared but unused** — `--sz-sidebar-rail` and
`--sz-topbar-compact` — so the Canvas build does not go looking for a rail that was never
implemented.

Then a **variant-theming section**. Eighteen further custom properties are declared
*outside* `:root`, scoped to a variant class, and they all alias back to base tokens:
`--template-color` / `--template-soft` at `src/styles.css:3608-3631` (four template
states) and `--type-color` / `--type-soft` / `--type-border` at `src/styles.css:4870-4882`
(three type states), plus `--score` at `:2168`. Canvas has no scoped custom properties,
so document each set as the `If(status = …, RGBA(…), …)` formula that replaces it — one
worked formula per set. Note that `--score: 0deg` drives the arc substitute described at
`src/styles.css:2076` and does not port as an angle at all.

Finally, an **`App.Formulas` block** — a ready-to-paste Power Fx snippet declaring every
token as a named formula, so the Canvas planner can lift it wholesale.

### `docs/04-design-system/02-component-patterns.md`

Sources: `src/styles.css` (all of it) and the component functions in `src/App.tsx`.

For each recurring UI pattern, one section with:

- the CSS class name(s) and the `App.tsx` component/function that renders it, with
  `file:line`;
- what it is composed of (surface, border, radius, padding, typography, states);
- its **Canvas control mapping** — the specific control to use and why. Prefer the
  modern/semantic controls: `ModernCard` for cards, `Badge` for status chips, `Avatar`
  for user representation, `Progress` for progress, `ModernTabList` for in-screen tabs,
  `ModernText` for text, `ModernButton` for actions, `Gallery` (with one AutoLayout
  `GroupContainer` in the template) for lists.
- Where the mockup already annotates a Canvas decision in a comment, quote it.

**Start from the shared React primitives** — they are already factored, so each one maps to
exactly one Canvas component or pattern. Verify each line number, then document all of them:

| Component | `App.tsx` | Renders |
| --- | --- | --- |
| `Icon({name})` | `:125` | a Unicode glyph map — **no icon font, no SVG library** |
| `StatusChip` | `:155` | `status status-{status}` pill |
| `InspectionWorkflowStatus` | `:160` | paired `.workflow-pair` + `.workflow-supervisor` chips |
| `SupervisorSignatureStatus` | `:210` | signed / waiting |
| `Empty` | `:220` | `◇` glyph + message |
| `PageHead` | `:228` | eyebrow + title + leading action + right actions |
| `Field` | `:254` | label / control / hint |
| `Modal` | `:271` | backdrop + `min(520px,100%)`, `.wide` = `min(720px,100%)` |
| `AppDialogProvider` / `useAppDialog` | `:317` / `:379` | promise-based confirm/prompt, no native dialogs |
| `SignatureModal` | `:385` | ruled pad + `<canvas>` pointer drawing |
| `PhotoCapture` | `:527` | capture button, previews, sync status |
| `UserAvatar` | `:823` | initials fallback or `<img>` |
| `Stat` | `:2356` | tone tile — `navy` / `amber` / `red` / `green` |
| `Quick` | `:2398` | row button, `40px 1fr 18px` grid |
| `InfoRow` | `:3290` | label left / bold value right |
| `ChecklistEditor` | `:3307` | shared by Operator and QA |

Two of these need extra care in the Canvas mapping:

- **`Icon` is a Unicode glyph map, not an icon font** — `dashboard:"▦" add:"+" checklist:"☑"
  qa:"◎" ng:"⚠" approval:"✓" history:"↺" reports:"▥" templates:"▤" admin:"⚙" logout:"↪"
  bell:"♢" menu:"☰" search:"⌕" back:"←" close:"×" photo:"▧" scan:"⌗" sign:"✎" download:"⇩"`.
  Reproduce the full map as a table and decide, per glyph, whether the Canvas build uses the
  same character in a `ModernText` or a built-in Canvas icon. Say which, for every entry.
- **`SignatureModal` has no Canvas equivalent.** Canvas has a pen-input control with a
  different API and different output. Document what the mockup captures and what the
  substitute must produce, and mark it `TODO(decide):` if the trade-off is not obvious.

Then the **label lookup tables**, which are the highest-value artifact in the file for a
Canvas build because they are pure data: `statusLabel` and `roleLabel` at
`src/App.tsx:106-114`, `navMeta` at `:985-998`, and `notificationTypeLabel` /
`notificationSeverity` at `src/notifications.ts:9-23` (this pair is the canonical
severity → tone mapping). Reproduce each in full, Vietnamese verbatim, as a Power Fx
`Switch()` or a static table the Canvas app can hold in `App.Formulas`.

Then cover the remaining patterns: the app shell (`.app-shell` + fixed 68px `.topbar` +
fixed 232px `.sidebar` + `.main-content` with `max-width: 1700px`, and the mobile drawer
with `.menu-btn` / `.sidebar.open` / `.drawer-shade`); `.panel` and `.panel-head` as the
universal container; the named layout grids (`.form-layout`, `.workspace-layout`,
`.approval-layout` three-pane, `.qa-layout`, `.stats-grid`, `.report-grid`, `.ng-grid`,
`.product-type-grid`, `.dashboard-grid`); accent-bar variants (`.stat-card` 3px top border,
`.hero-strip` / `.order-session-card` / `.product-banner` / `.info-note` left border,
`.check-item.has-fail` 4px left danger); tables; status badges; the checklist point row;
form inputs at 46px; the `.btn` base plus its `.primary` / `.success` / `.danger` /
`.danger-outline` / `.ghost` / `.full` / `.small` / `.scan` modifiers; `.segmented`;
`.tabs`; modals and alerts; evidence/photo tiles; empty states; the 3-step wizard; and the
hand-built charts.

Two table idioms deserve their own subsection because they repeat everywhere and do **not**
port literally:

- `.table-wrap` (overflow-x auto) wrapping a bare `<table>`, with sticky `th` on
  `--clr-canvas`, uppercase 10px with `0.6px` letter-spacing (`src/styles.css:1290-1331`),
  and a `.row-link` `"Mở →"` button in the last column.
- The **two-line cell**: `td b` (primary value, bold) stacked over `td small` (muted meta).
  In Canvas this is two `ModernText` controls in a vertical `GroupContainer` inside the
  Gallery template — say so explicitly, because a naive port makes it one label.

**Charts are hand-built from divs — there is no chart library.** Document each substitute
and its Canvas equivalent: `.trend-columns` (bar), `.product-mix-bar` + `.mix-legend`
(stacked horizontal bar replacing a pie), `.pareto-list` / `.pareto-track`,
`.line-issue-chart`, `.status-overview-panel`, `.quality-column-chart`, `.score-ring`
(conic-gradient donut driven by `--score`), `.insight-progress`, `.progress`. Series
colours are fixed at `src/App.tsx:5060-5063`:
`["var(--clr-navy-700)", "var(--clr-success)", "var(--clr-warning)"]`. The `.score-ring`
is the one that does **not** port — Canvas cannot draw an arc; state the replacement.

Include an **anti-pattern list**: things the mockup deliberately avoids because Canvas
cannot do them, each quoted from its source comment:

- `::before` / `::after` decoration — `src/App.tsx:2371-2372`. **This is verifiable:
  `grep -c "::before\|::after" src/styles.css` returns `0` across 5,325 lines.** Decorative
  dots and arrows are real `<i>` elements. Report the grep result in the document.
- Smooth curves / `<svg><path>` — `src/styles.css:2019-2021`.
- `conic-gradient` pies — `src/styles.css:2075-2077` ("một hàng hình chữ nhật chia theo
  FillPortions thì tương đương một-đổi-một").
- Nested scroll regions — `src/styles.css:2704-2707` ("gallery lồng gallery là điều cấm").
- Hover-only affordances and absolute tablet coordinates — root `README.md:60-67`, which
  already lists six UI principles under *"Các nguyên tắc UI đang dùng để chuyển sang Canvas
  Apps"*. That list is the seed for this section; extend it rather than restating it.

Close with a short **cleanup notes** subsection, so the Canvas build does not port defects:

- Dead CSS with zero references in `App.tsx`: `.compare-panel`, `.compare-head`,
  `.compare-row`, `.copy-results`, `.qa-note`, `.mismatch-label`, `.bar-chart`,
  `.breakdown`, `.priority`, `.audit-line`, `.scan-box`. Verify before listing.
- Two competing status-class casings: `.status-Draft` mirrors the TypeScript enum exactly
  (which is what makes ``className={`status status-${status}`}`` work at `src/App.tsx:157`),
  while `.ng-state.open` and `.version-draft` are lowercased from `.toLowerCase()`.
  Recommend one for the Canvas build and say why.

### `docs/04-design-system/03-screen-inventory.md`

Sources: `src/App.tsx` and `docs/03-app-logic/01-navigation-and-routing.md`.

The routing doc already lists the 12 routes and the role tables — **link to it, do not
restate it**. This document adds the *visual* layer the routing doc omits.

Here is the component map. **Verify every line number before relying on it**, then use it
as the section order:

| `App.tsx` | Component | Route |
| --- | --- | --- |
| `:1000` | `Login` | — (pre-auth, with a 6-account quick-login) |
| `:1101` | `Shell` | all — topbar, role-filtered sidebar, bell, persistence banners |
| `:836` | `ProfileModal` | modal |
| `:1353` | `NotificationsPage` | `notifications` |
| `:1459` | `QualityManagerDashboard` | `dashboard` (Quality Manager only) |
| `:1839` | `Dashboard` | `dashboard` (all other roles) |
| `:2054` | `DashboardInsights` | within `dashboard` |
| `:2423` | `ProductTypeStep` | `new` / `qa-queue` step 1 |
| `:2514` | `OrderSessionStep` | step 2 |
| `:2653` | `NewInspection` | `new` / `qa-queue` step 3 — one component, `kind` prop |
| `:3307` | `ChecklistEditor` | shared |
| `:3451` | `InspectionWorkspace` | `inspection` |
| `:3822` | `QaInspection` | `qa-inspection` |
| `:4187` | `NgCases` | `ng` |
| `:4359` | `SupervisorConfirmation` | `approval` — three-pane |
| `:4642` | `History` | `history` — two modes, inspector vs supervisor |
| `:4923` | `Reports` | `reports` |
| `:5463` | `Templates` | `templates` |
| `:6518` | `Admin` | `admin` — four tabs |
| `:7122` | `SessionRoot` | root; keys `Shell` by `${user.id}-${user.role}` |

Note two structural facts that affect the screen count: `Dashboard` and
`QualityManagerDashboard` are **two different components behind one route**, and
`NewInspection` serves both `new` and `qa-queue` via a `kind` prop. Decide and record
whether each becomes one Canvas screen with conditional visibility or two screens — this
is a real decision the Canvas planner will otherwise make badly.

One section per route (`dashboard`, `new`, `inspection`, `qa-queue`, `qa-inspection`,
`ng`, `approval`, `notifications`, `history`, `reports`, `templates`, `admin`):

- the `App.tsx` component and `file:line`;
- the layout skeleton as an indented tree of regions, naming the container for each;
- which patterns from `02-component-patterns.md` appear;
- how it reflows — the mockup uses container breakpoints, not fixed tablet coordinates
  (see the "Kiến trúc chuyển đổi" section of the root `README.md`); record which of the six
  breakpoints (`1180/900/760/640/560/500`) this screen actually responds to and what
  changes at each. Several screens have per-screen reasoning comments in the stylesheet —
  `src/styles.css:4049`, `:4065`, `:4135`, `:4204` — quote them where they apply;
- role variants — a dashboard rendered for Operator differs from Quality Manager;
- the **proposed Canvas screen name and control name prefix**. Control names are unique
  across the whole app, so give each screen a distinct prefix (e.g. `Dash`, `NewIns`,
  `InsEdit`, `QaQueue`, `Appr`, `Ng`, `Hist`, `Rpt`, `Tpl`, `Admin`, `Notif`).

Cross-reference `audit-screens/*.png` where a screenshot shows the screen.

### `docs/04-design-system/04-responsive-rules.md`

**Responsive layout is a hard requirement on every Canvas screen in this app, and this
document is normative.** Write it that way — a specification with a completion gate, not
advice.

Ground it in what the mockup already committed to: root `README.md:60-67`
(*"container ngang/dọc và breakpoint rõ ràng; không phụ thuộc tọa độ tuyệt đối theo
tablet"*), the six CSS breakpoints, and the per-screen reasoning comments at
`src/styles.css:4049`, `:4065`, `:4135`, `:4204`.

Cover, in this order:

1. **Why it is not negotiable** — a table of role → device → consequence. Operator, QA and
   Supervisor are all on shop-floor tablets, in both orientations; they generate almost all
   the transactions.
2. **Prerequisites** — Settings → Display: **Scale to fit off**, Lock aspect ratio off,
   Lock orientation off. Explain that with Scale to fit on, `Parent.Width` reports the
   design width forever and every other rule becomes decorative. Note that
   `App.DesignWidth`/`DesignHeight` are then irrelevant.
3. **The breakpoint system** — `App.SizeBreakpoints` produces four tiers read back as
   `Parent.Size`. Set it to `[640, 900, 1180]` and show that three of the mockup's six CSS
   breakpoints map onto it exactly; the other three (760, 560, 500) fold into the tier
   above. Give the tier table. State the rule that tier is read **live** from
   `Parent.Size`, never cached in an `OnVisible` variable, and that `Parent.Width` is used
   rather than `App.Width`. Tell the reader to confirm the property and enum spelling with
   `describe_control`.
4. **Container rules** — a root container on every screen (no control is a direct child of
   the screen), `LayoutOverflowY: =LayoutOverflow.Scroll` on that root, exactly one scroll
   container per screen (`src/styles.css:2704-2707`), a reflow strategy on every horizontal
   row of 3+ controls, and `LayoutMinWidth`/`LayoutMinHeight` on anything that must not be
   crushed. Give worked `LayoutDirection` / `LayoutWrap` / `Visible` idioms.
5. **Sizing** — never a bare literal. A table of the allowed forms (`Parent.Width`,
   `FillPortions`, `Min(...)`, `sz*` tokens) and the four things fixed pixels are still
   legitimate for.
6. **Per-pattern specification** — a table with a row per pattern from
   `02-component-patterns.md` and a column per tier, saying exactly what each does at each
   size. Include the approval queue, and quote `src/styles.css:4135-4138` in full: it does
   not merely permit the horizontal-strip reflow, it prescribes it and names the Canvas
   control. Add the rule that hiding a navigation affordance is never an acceptable
   reflow — relocate it.
7. **The navigation drawer and hamburger button** — the most repeated responsive block in
   the app, and worth its own section. Read `src/styles.css:807-884` (base) and the
   overrides at `:4009-4058` (≤900) and `:4159-4172` (≤640). Record: that the drawer is
   **wider** than the desktop sidebar (280 at Medium, 260 at Small, against `szSidebar`
   232) and quote `src/styles.css:4020-4021` for why — the primary device is a tablet and
   an icon-only rail cannot be used one-handed on the line, which is also why
   `--sz-sidebar-rail` is dead; that the topbar shrinks to `szTopbarCompact` 60 below 640
   and the drawer and scrim follow it; that the scrim starts **below** the topbar
   (`inset: var(--sz-topbar) 0 0`) so the hamburger stays reachable; that the topbar
   profile block **relocates** into the drawer rather than disappearing; the nav item
   styling table including the 3px inset active marker and the 46px `szInput` height; the
   `varNavOpen` app-level variable; and the three required close paths — scrim, hamburger,
   and **every `Navigate()`**, since each screen owns a separate drawer instance. Note that
   the 0.2s slide does not port.
8. **Galleries** — `Gallery` is Classic and positions template children absolutely, so
   exactly one AutoLayout container per template. `TemplateSize` fits the tallest state and
   grows with the tier. Header `FillPortions` must match the row's. Show the YAML.
9. **Text and touch** — wrapping, verifying against the longest realistic Vietnamese
   string (diacritics need vertical room), never shrinking font size to fit, 44px at every
   tier.
10. **Orientation** — both orientations on every tablet screen; a 10" tablet crosses tiers
   on rotation; rotation is free provided nothing was cached.
11. **Definition of done** — a checkbox gate, checked at 1280 / 1024 / 768 / 375 and in
    both orientations, including the drawer checks.
12. **Failures to expect** — symptom → cause table.

Then make this requirement visible from the other documents rather than leaving it in one
file: a normative note near the top of `02-component-patterns.md`, `03-screen-inventory.md`
§Global reflow and `01-authoring-guide.md`, a pointer from `01-design-tokens.md`
§Breakpoints, and responsive lines added to the review checklist in
`03-coding-conventions.md`.

### `docs/05-power-platform/01-authoring-guide.md`

This is the document a `/canvas-apps:canvas-app` run is pointed at. Write it in the
**exact section order the Canvas planner's shared plan uses**, so it can be lifted
almost verbatim:

```text
## Aesthetic Direction     — palette description, primary background, accent,
                             text primary/secondary, typography, all as RGBA()
## Visual Contract         — type roles (exact size + weight per role), spacing scale,
                             surfaces (page/panel/card/border/shadow), action treatment
                             (primary/secondary/destructive/disabled), density rules
                             for desktop / tablet / phone
## Layout Strategy         — AutoLayout vs ManualLayout per region, breakpoint formulas
                             derived from current width (not OnVisible variables),
                             the rule that the screen root scrolls
                             (LayoutOverflowY: =LayoutOverflow.Scroll)
## Named State             — the App.Formulas token block, plus the app-level variables
                             and collections implied by src/store.tsx
## Control Naming          — control-type abbreviation + per-screen prefix, with the
                             prefix table from 03-screen-inventory.md
## Cross-Screen Contracts  — the navigation items in exact order per role (from
                             navByRole in src/App.tsx:961-984), the rule that no screen
                             injects extra nav children, and ModernButton for
                             cross-screen navigation vs ModernTabList for in-screen tabs
## YAML Conventions        — formula prefix, multi-line formula syntax, string and
                             record-literal quoting, enum escaping
```

Add a **"Copy conventions"** section before the closing one. The Canvas planner writes UI
text and will get this wrong without an explicit rule. The app is Vietnamese
(`index.html` is `<html lang="vi">`, dates via `Intl.DateTimeFormat("vi-VN", …)` at
`src/App.tsx:1872` and `:5267`) but follows a consistent **bilingual pattern**:

- **Eyebrow / kicker is English, uppercase** — `"WORKFLOW INBOX"`,
  `"QUALITY MANAGER · AUDIT"`, `"NON-CONFORMITY"`, `"QUALITY ANALYTICS"`,
  `"CHECKLIST ADMINISTRATION"`, `"TRACEABILITY"`, `"CONFIRMATION AUDIT"`.
- **Page title `<h1>` is Vietnamese** — `"Thông báo nghiệp vụ"`,
  `"Dashboard & báo cáo chất lượng"`, `"Xác nhận phiếu kiểm tra"`.
- **Panel heads repeat it in miniature**: `<h2>` Vietnamese over an English `<p>` subtitle
  that CSS uppercases (`src/styles.css:1283`). Example at `src/App.tsx:1969-1970` —
  `<h2>Công việc gần đây</h2>` over `<p>Recent inspections</p>`.
- **Checklist points are stored bilingually** — `ChecklistItem.nameVi` / `nameEn`
  (`src/types.ts:101-102`), rendered as bold Vietnamese over `code · nameEn`
  (`src/App.tsx:3367-3370`).
- **Domain vocabulary stays English inside Vietnamese sentences**: `Pass`, `Fail`, `NG`,
  `Shipment OK`, `Production Order`, `Part No.`, `Serial`, `Quantity`, `Supervisor`,
  `Line`, `Shift`, `R1`/`R2`.
- **The middot `·` is the universal separator** in secondary text, and **`→` terminates
  every "go there" affordance** (`"Mở →"`, `"Xem tất cả →"`).
- Validation messages are Vietnamese and templated (`src/domain.ts:184-215`), e.g.
  `` `Mục ${item.no}: Fail bắt buộc phải có ít nhất 1 ảnh` ``. In Canvas these become
  Power Fx string interpolation — give one worked conversion.

State the rule as: *never translate an existing string, never invent a new English label
where the pattern calls for Vietnamese, and reuse `statusLabel` / `roleLabel` /
`navMeta` verbatim rather than writing fresh copy.*

Also record the **accessibility conventions already in place**, because the Canvas QA
checks grade on them and the mockup already did the work: `aria-label` on 16+ controls,
`aria-hidden` on every icon, `aria-expanded` on disclosures, `aria-pressed` on Pass/Fail,
`role="group"/"img"/"progressbar"/"alert"/"status"`, `aria-live`/`aria-busy` on evidence
upload, `aria-valuemin/max/now` on the checklist progress bar. Map each to its Canvas
equivalent — mostly `AccessibleLabel`, plus `TabIndex` on interactive galleries — and
carry forward the 44px minimum tap target from `--sz-touch`.

Add a closing **"Rules that must survive the port"** section: the ten rules from
`docs/README.md`, restated as Canvas acceptance criteria (what control, what event, what
observable result), because the Canvas planner is graded on Action Contracts.

### `docs/05-power-platform/02-dataverse-binding.md`

Source: `src/dataverse.ts` (1,611 lines), cross-checked against
`docs/01-technical/02-data-model.md`.

A copy-paste binding sheet, not a re-explanation of the data model:

- One table per section: logical name, primary name column, and a
  `column | type | choice values | notes` table.
- Tables: `bvnv2_inspection`, `bvnv2_inspectionresult`, `bvnv2_evidence`,
  `bvnv2_checklisttemplate`, `bvnv2_checklistitem`, `bvnv2_orderworksession`,
  `bvnv2_ngcase`, `bvnv2_notification`, `bvnv2_approvalassignmentaudit`,
  `bvnv2_userprofile`, `bvnv2_line`, `bvnv2_shift`, `bvnv2_appconfig`,
  `bvnv2_samplingrule`, plus the SharePoint library `lib_Evidence`.
- **Every choice/option-set with its integer values and both labels.** The union types are
  all in `src/types.ts` — enumerate each one, then pair it with its Vietnamese label from
  `statusLabel` / `roleLabel` (`src/App.tsx:106-114`) and `notificationTypeLabel`
  (`src/notifications.ts:9-23`):
  `Role` (6), `InspectionStatus` (7: `Draft`, `Cancelled`, `Voided`, `Submitted`,
  `CrossCheckFailed`, `PendingSupervisorConfirmation`, `ShipmentOK`), `ResultValue`
  (`Pass`/`Fail`/null — note the null is "not yet answered", not a third value),
  `EvidenceSyncStatus` (4), `ProductType` (3), `EvidenceType` (7),
  `OrderWorkSessionStatus` (4), `NotificationType` (5), `NotificationSeverity` (4).
  Plus the inline unions: `ChecklistTemplate.status`
  (`Draft`/`Active`/`Archived`/`Retired`), `NgCase.status`
  (`PendingSignatures`/`Open`/`Resolved`), `NgCase.reason` (`Mismatch`/`Fail`/`Both`),
  `NgCase.comparisonOutcome` (`Mismatch`/`ProductFail`/`MismatchAndFail`),
  `Inspection.stage` (`Production`/`Warehouse`), `Inspection.kind` (`Operator`/`QA`).
- Include the **config defaults** from `src/data.ts:77-87` — the per-product-type QA
  sampling rates (GearBox 100%, Motor 10%, GearMotor 100%), `maxPhotos: 3`,
  `maxOverallPhotos: 6`, `templateVersion: 'v1.2'`, `approvalEscalationHours: 8` — since
  these seed `bvnv2_appconfig` and `bvnv2_samplingrule`.
- Include the **seed data** as concrete test values the Canvas build can use: PO
  `PO-GB-2026-301` / Part `GB-120-PL-STD` / Serial `GBX-260824-101`, the six demo users
  (`OP001`, `QA001`, `SUP001`, `SUPQA001`, `QM001`, `ADM001`), lines `L01`–`L12`, shifts
  `S1`–`S3`. The Canvas planner's Functional Test Matrix needs concrete seeded IDs.
- A **delegation section**: which columns are safe to filter server-side and which are
  not, grounded in the existing warning at `src/domain.ts:495` and the delegation notes
  in `docs/01-technical/02-data-model.md`.
- Flag the prefix discrepancy: the root `README.md` uses an older `bvn_*` prefix while
  the code and `docs/01-technical/02-data-model.md` use `bvnv2_*`. State that `bvnv2_*`
  is correct.
- Note `bvnv2_target` exists only for Canvas screen navigation (`src/dataverse.ts:142`).

### `docs/05-power-platform/03-coding-conventions.md`

Sources: `docs/01-technical/08-dev-setup-and-build.md` §9, `docs/01-technical/01-architecture-overview.md`
(the layering table with its "Must not do" column), `docs/01-technical/07-testing-and-quality.md` §4,
and the actual code.

`08-dev-setup-and-build.md` §9 already lists six conventions — **do not restate them,
translate each one into its Power Platform equivalent**:

| Mockup convention | Canvas / Dataverse equivalent |
| --- | --- |
| Business rules are pure functions in `domain.ts` | Named formulas in `App.Formulas`, or a plug-in |
| Writes return `string \| null`, failures are messages not exceptions | … |
| Compare PO/Serial/Part No. through `normalizeBusinessValue` | … |
| Search with `matchesSearchPrefix`, never concatenate-and-Contains | … (delegation) |
| Deactivate, never delete; archive evidence | … (statecode) |
| User-facing strings are Vietnamese | … |

Fill the right column from the code. Add the layering rule — "no operation trusts its
arguments; each re-reads the stored record and re-checks ownership, role and status" —
and say where that lands in Canvas (Power Fx service layer, or a plug-in, and why UI
validation is convenience while service validation is the contract).

## Verification before you finish

Run these checks and report the result of each:

1. All 63 `:root` tokens in `src/styles.css:1-80` appear in `01-design-tokens.md`
   (36 `--clr-*`, 9 `--spc-*`, 4 `--rad-*`, 8 `--fnt-*`, 6 `--sz-*`) — count them — and
   the 18 scoped variant tokens each have a replacement formula.
2. Every colour token has both a hex and an `RGBA()` literal.
3. All 12 routes from `docs/03-app-logic/01-navigation-and-routing.md` have a section in
   `03-screen-inventory.md`, and every control name prefix is unique.
4. `01-authoring-guide.md` has all seven `##` sections in the order listed above, and its
   opening states that responsive layout is a hard requirement.
4b. `04-responsive-rules.md` exists, its §10 is a checkbox gate, and the four other
   documents each carry a normative pointer to it.
5. Every `bvnv2_*` table referenced in `src/dataverse.ts` appears in
   `02-dataverse-binding.md`, and every union type in `src/types.ts` has its values
   enumerated.
6. Every `file:line` citation you wrote actually points at what you claim — spot-check at
   least ten, **including every line number this prompt handed you**, since the component
   map and token line ranges above were gathered separately and may have drifted.
7. `grep -c "::before\|::after" src/styles.css` still returns `0`. If it does not, the
   zero-pseudo-element rule has been broken since this prompt was written — report it
   rather than documenting it as still true.
8. No value anywhere in your output came from `tools/docs/doc.css`. Spot-check that none
   of `#0f2a4d`, `#0b6bcb`, `#127a4a`, `#a35a00`, `#b3261e` appears in any deliverable.
9. Every `Icon` glyph in the map at `src/App.tsx:125` has a Canvas decision recorded.
10. `npm run docs:pdf` still succeeds (it fails hard on a malformed Mermaid diagram).

Then update `docs/README.md`: add `04-design-system/` and `05-power-platform/` to the
Contents section and to the "Start here" table (a Canvas App builder should be pointed at
`05-power-platform/01-authoring-guide.md` first).

## How this gets used afterwards

A later session runs, in a directory containing `App.pa.yaml`:

```text
/canvas-apps:canvas-app Build the BVN Online Checklist 16 Point app.
Follow docs/05-power-platform/01-authoring-guide.md exactly for the aesthetic direction,
visual contract, layout strategy, control naming and cross-screen contracts.
Screen list and per-screen layout: docs/04-design-system/03-screen-inventory.md.
Control mappings: docs/04-design-system/02-component-patterns.md.
Business rules and acceptance criteria: docs/01-technical/03-domain-rules-reference.md.
Do not invent a palette; every colour is in docs/04-design-system/01-design-tokens.md.
```

So write these documents to be *read by an agent under a token budget*: front-load the
tables, keep prose short, and make every value copy-pasteable.
