# Canvas App Authoring Guide

**Point `/canvas-apps:canvas-app` at this document.** It is written in the exact section
order the Canvas planner's shared plan uses, so it can be lifted into
`canvas-app-shared.md` almost verbatim.

Sources: [../04-design-system/01-design-tokens.md](../04-design-system/01-design-tokens.md)
(values), [../04-design-system/02-component-patterns.md](../04-design-system/02-component-patterns.md)
(control mappings), [../04-design-system/03-screen-inventory.md](../04-design-system/03-screen-inventory.md)
(screens and prefixes), [../01-technical/03-domain-rules-reference.md](../01-technical/03-domain-rules-reference.md)
(rules and their exact refusal messages).

Do not invent a palette. Every colour this app uses is already an `RGBA()` literal in the
tokens document.

> **Responsive layout is a hard requirement on every screen.**
> [../04-design-system/04-responsive-rules.md](../04-design-system/04-responsive-rules.md)
> is normative and its §11 is a completion gate — a screen that does not pass it is not
> finished. Read it before authoring the first screen, and set the app-level display
> settings in its §2 before authoring anything at all. Operator, QA and Supervisor all work
> on tablets, in both orientations.

## Aesthetic Direction

**Palette.** Deep navy industrial. A near-black navy chrome (topbar, sidebar) frames a
cool off-white workspace; colour is reserved almost entirely for status. This is a
shop-floor quality system where the only thing that should catch the eye is a `Fail`, an
NG case, or an overdue confirmation — not the furniture.

| Role | Value |
| --- | --- |
| Primary background (page) | `RGBA(245, 247, 250, 1)` — `clrCanvas` |
| Surface (panel, card) | `RGBA(255, 255, 255, 1)` — `clrSurface` |
| Chrome — topbar | `RGBA(8, 26, 47, 1)` — `clrNavy950` |
| Chrome — sidebar | `RGBA(11, 35, 65, 1)` — `clrNavy900` |
| Accent (primary action) | `RGBA(18, 54, 94, 1)` — `clrNavy800` |
| Accent (link, tab rule, chart series 1) | `RGBA(27, 75, 122, 1)` — `clrNavy700` |
| Text primary | `RGBA(20, 32, 51, 1)` — `clrTextPrimary` |
| Text secondary | `RGBA(53, 70, 90, 1)` — `clrTextSecondary` |
| Text muted | `RGBA(101, 114, 135, 1)` — `clrTextMuted` |
| Success | `RGBA(11, 143, 135, 1)` — `clrSuccess` (teal, not green) |
| Warning | `RGBA(183, 121, 31, 1)` — `clrWarning` (amber) |
| Danger | `RGBA(196, 61, 61, 1)` — `clrDanger` |
| Focus ring | `RGBA(111, 167, 219, 1)` — `clrFocus` |
| Modal scrim | `RGBA(6, 21, 37, 0.6)` — `clrOverlay` |

Success is **teal**, not green — it reads as a measured state, not a celebration. Keep it.

**Typography.** `Font.'Segoe UI'`. Inter is declared in the mockup but never loaded, so
Segoe UI is what users actually see; do not chase a custom font.

Scale, in pixels: **9 / 10 / 11 / 12 / 15 / 18 / 24 / 32**. Dense by design — it was built
so a 16-point checklist fits a tablet without scrolling. Do not inflate the body size to
14–16; that breaks the density the whole app depends on.

Weights collapse to the Canvas enum: CSS 700–750 → `FontWeight.Semibold`, 800–900 →
`FontWeight.Bold`.

**Differentiation.** The one thing a user remembers is the **status chip**. Every record
in every list carries one, always the same shape, always drawn from the same four-part
colour ramp. Get the chips right and the app reads as one system; get them inconsistent
and nothing else rescues it.

## Visual Contract

### Type roles

| Role | Size | Weight | Colour |
| --- | --- | --- | --- |
| Page title (`h1`) | `fntH2` 24 | Bold | `clrNavy900` |
| Section heading (`h2`) | `fntH2` 24 | Bold | `clrTextPrimary` |
| Panel heading | `fntH3` 18 | Bold | `clrTextPrimary` |
| Card title / emphasised body | `fntBodyLg` 15 | Semibold | `clrTextPrimary` |
| Body | `fntBody` 12 | Normal | `clrTextPrimary` |
| Field label | `fntLabel` 11 | Semibold | `clrTextSecondary` |
| Eyebrow / kicker | `fntLabel` 11 | Semibold, uppercase | `clrTextMuted` |
| Table header | `fntCaption` 10 | Bold, uppercase | `clrTextTertiary` |
| Status chip | `fntCaption` 10 | Bold | per ramp |
| Meta / hint (`small`) | `fntCaption` 10 | Normal | `clrTextMuted` |
| Chart axis label | `fntMicro` 9 | Normal | `clrTextFaint` |

`fntMicro` and `fntCaption` are **display-only**. Never label an interactive control at 9
or 10px.

### Spacing

Scale: **4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48**. Every `Padding*` and `Gap` takes one
of these. No literals.

Common applications: card padding `spc16`; panel gap `spc16`; section gap `spc20`; page
horizontal padding `spc32`; page bottom padding `spc48`; gap between a label and its
control `spc8`; gap inside a chip `spc4` / `spc8`.

### Surfaces

| Surface | Fill | Border | Radius | Elevation |
| --- | --- | --- | --- | --- |
| Page | `clrCanvas` | — | — | — |
| Page head | — (sits on `clrCanvas`) | none | — | none |
| Panel / card | `clrSurface` | 1px `clrBorder` | `radMd` 8 | none |
| Inset / secondary | `clrSurfaceAlt` | — | `radSm` 4 | none |
| Raised card (product type) | `clrSurface` | 1px `clrBorder` | `radLg` 12 | `DropShadow.Regular` |
| Floating (notification pop) | `clrSurface` | 1px `clrBorder` | `radMd` 8 | `DropShadow.Heavy` |
| Modal | `clrSurface` | — | `radMd` 8 | `DropShadow.Heavy` |
| Scrim | `clrOverlay` | — | — | — |

Panels are **flat** — a 1px border, no shadow. Elevation is reserved for things that
genuinely float. Do not add shadows to panels to make them "pop".

**Set foreground wherever you set background.** Text does not inherit a contrasting
colour. Every container `Fill` obliges a matching `Color` on the text inside it.
Dark-on-dark passes every automated check and is unreadable.

### Actions

| Treatment | Fill | Border | Text | Use |
| --- | --- | --- | --- | --- |
| Primary | `clrNavy800` | `clrNavy800` | `clrTextInverse` | The one main action per surface |
| Secondary / ghost | `clrSurface` | `clrBorder` | `clrNavy900` | Everything else |
| Success | `clrSuccess` | `clrSuccess` | `clrTextInverse` | Confirm — the confirm dialog and the Supervisor confirm action |
| Destructive | `clrDanger` | `clrDanger` | `clrTextInverse` | Void |
| Destructive outline | `clrSurface` | `clrDangerBorder` | `clrDanger` | Cancel a draft |
| Disabled | as above | as above | as above, 50% | `DisplayMode.Disabled` |

All buttons: `min-height` **44** (`szTouch`), `radMd` 8, `FontWeight.Semibold`,
horizontal padding `spc20`, `spc8` gap between icon and label.

Disabled is 50% opacity in CSS. In Canvas, use `DisplayMode.Disabled` and let the platform
render it — do not hand-tint colours to fake the state, because the platform also
suppresses `OnSelect`, which hand-tinting does not.

Counts from the mockup, as a density guide: `btn ghost` ×23, `btn primary` ×17,
`btn primary full` ×6, `btn small ghost` ×5, `btn danger-outline` ×5. Ghost outnumbers
primary roughly 3:2 — one primary per surface, everything else quiet.

### Density

| Width | Rule |
| --- | --- |
| ≥ 1180 | Full multi-column layouts as authored |
| < 1180 | Multi-column grids begin collapsing |
| < 900 | Sidebar becomes a drawer, on every screen |
| < 760 | Side panels stack **under** main content, never above |
| < 640 | Dense controls go full-width; result buttons `FillPortions: =1` |

At phone width, an inspection row must still show **identity** (code and serial),
**status**, and its required lifecycle action — or an immediately visible entry to a
detail that has them. Never drop the identity to save space.

Every horizontal row of more than two controls needs a reflow strategy: set
`LayoutWrap: =true`, or drive `LayoutDirection` from a width breakpoint. A four-column
stat row that never wraps is the most common defect in generated Canvas apps and it is
invisible at the width you authored at.

## Layout Strategy

**Responsive on every screen, without exception.** The full contract — app settings,
breakpoint tiers, container rules, per-pattern behaviour at each tier, and the completion
gate — is
[../04-design-system/04-responsive-rules.md](../04-design-system/04-responsive-rules.md).
What follows is the summary; that document governs.

Set `App.SizeBreakpoints` to `[640, 900, 1180]` so the platform's four tiers line up with
this app's real breakpoints, and read the tier live from `Parent.Size`.

**AutoLayout by default; ManualLayout only for the fixed chrome.**

| Region | Strategy |
| --- | --- |
| Topbar, sidebar | `ManualLayout` — fixed position and size |
| Content root | `AutoLayout` vertical, `LayoutOverflowY: =LayoutOverflow.Scroll` |
| Panels, forms, toolbars | `AutoLayout` |
| Gallery row template | **One** AutoLayout `GroupContainer`, then build inside it |

**The screen root must scroll.** Canvas screens do not scroll on their own. Any screen
holding a gallery, a form, or more than about three stacked sections needs
`LayoutOverflowY: =LayoutOverflow.Scroll` on its root container, or content below the fold
is unreachable.

**One scroll container per screen.** `src/styles.css:2704-2707` is explicit —
*"gallery lồng gallery là điều cấm"*. Nested scroll regions leave the user unable to tell
which region is moving, and the 16-point list ends up clipped in the middle.

**Gallery rows need their own container.** `Gallery` is a Classic control and positions
its template children absolutely, so a row authored at desktop width stays at desktop
width everywhere. Exactly one AutoLayout `GroupContainer` in the template, everything else
inside it.

**Size from width, never from a variable.** Breakpoints are formulas evaluated against the
current width:

```powerfx
// App.Formulas
bpWide    = 1180;
bpDrawer  =  900;
bpStack   =  760;
bpCompact =  640;
```

A property reads `Parent.Width < bpStack` and re-evaluates on resize. A variable set in
`OnVisible` does not, and the layout is wrong the moment the device rotates.

Never write `Width: =1120`. Use `Parent.Width`, `FillPortions`, or `Min(Parent.Width, n)`.
Reserve fixed pixels for the `sz*` values, icons, avatars and steppers — and keep every
interactive one at 44 or larger.

**Target devices.** The Supervisor is the primary tablet user
(`src/styles.css:4135-4138`); Operator and QA work on shop-floor tablets. Quality Manager
and Administrator are desktop. Author at tablet width first and verify at 640.

## Named State

### Design tokens

Paste the full `App.Formulas` block from
[../04-design-system/01-design-tokens.md](../04-design-system/01-design-tokens.md) §11 —
36 colours, 9 spacings, 3 radii, 8 font sizes, 4 structural sizes, plus `TypeColor()`,
`TypeSoft()`, `TypeBorder()` and the breakpoints above.

**Named formulas, not `Set()` in `App.OnStart`.** Named formulas are declarative,
recomputed automatically, and cost nothing at startup. Loading 36 colours into global
variables at launch delays first paint for no benefit. See
[03-coding-conventions.md](03-coding-conventions.md) §2.

### Status label maps

These are pure data and belong in `App.Formulas` too. Vietnamese verbatim — these strings
are part of the specification, not copy to be re-translated.

```powerfx
StatusLabel(s: Text): Text =
    Switch(s,
        "Draft",                          "Bản nháp",
        "Cancelled",                      "Đã hủy",
        "Voided",                         "Đã vô hiệu",
        "Submitted",                      "Chờ đối ứng",
        "CrossCheckFailed",               "NG đang mở",
        "PendingSupervisorConfirmation",  "Đã đối chiếu · Chờ Supervisor",
        "ShipmentOK",                     "Shipment OK",
        s);

RoleLabel(r: Text): Text =
    Switch(r,
        "Operator",           "Nhân viên kiểm tra",
        "QA",                 "QA",
        "SupervisorOperator", "Giám sát Operator",
        "SupervisorQA",       "Giám sát QA",
        "QualityManager",     "Quản lý chất lượng",
        "Admin",              "Quản trị viên",
        r);

NotificationTypeLabel(t: Text): Text =
    Switch(t,
        "SupervisorConfirmationRequested", "Chờ xác nhận",
        "SupervisorConfirmationOverdue",   "Xác nhận quá hạn",
        "NgOpened",                        "NG mới",
        "ReinspectionRequested",           "Kiểm tra lại",
        "ShipmentOK",                      "Shipment OK",
        t);
```

Plus `StatusBg()` / `StatusText()` from
[../04-design-system/02-component-patterns.md](../04-design-system/02-component-patterns.md) §5.

### App-level variables

Genuinely global state, from `Shell` and `StoreProvider`:

| Variable | Holds | Set in |
| --- | --- | --- |
| `varUser` | The `bvnv2_userprofile` row for `User().Email` | `App.OnStart` |
| `varRole` | `varUser.bvnv2_role` as text | `App.OnStart` |
| `varNavOpen` | Drawer state below `bpDrawer` | Topbar toggle |
| `varSelectedId` | Record id carried across a `Navigate()` | Each navigation |
| `varDialog` | Pending confirm/prompt request | Dialog call sites |

Everything else is screen-local context, set on `Navigate()` or in `OnVisible`.

**`App.OnStart` does exactly two things**: resolve the user profile and set `varRole`.
It must not navigate, and it must not preload collections — see
[03-coding-conventions.md](03-coding-conventions.md) §3.

### Collections

**Do not `ClearCollect()` the operational tables.** `bvnv2_inspection` grows without
bound; collecting it locally guarantees a delegation cliff. Bind galleries directly to
filtered data sources.

Small, stable catalogues are worth collecting once in `OnStart`:
`bvnv2_line`, `bvnv2_shift`, `bvnv2_appconfig`, `bvnv2_samplingrule`. All are well under
500 rows and every screen reads them.

For local mock/demo scenarios keep collections to roughly 5–8 short rows.

## Control Naming

**Control names are unique across the entire app, not per screen.** Two screens may not
both hold a control named `NavBar`; the compiler rejects the second with
*"An entity with name '…' already exists"*.

Format: **control-type abbreviation + screen prefix + role**.

| Abbreviation | Control |
| --- | --- |
| `con` | `GroupContainer` |
| `gal` | `Gallery` |
| `lbl` | `ModernText` |
| `btn` | `ModernButton` |
| `txt` | `ModernTextInput` |
| `drp` | `ModernDropdown` |
| `cmb` | `ModernCombobox` |
| `rad` | `ModernRadio` |
| `bdg` | `Badge` |
| `avt` | `Avatar` |
| `crd` | `ModernCard` |
| `tab` | `ModernTabList` |
| `prg` | `Progress` |
| `ico` | `Icon` |
| `img` | `Image` |
| `rec` | `Rectangle` |
| `dat` | `DatePicker` |

Screen prefixes are in
[../04-design-system/03-screen-inventory.md](../04-design-system/03-screen-inventory.md)
§Screen prefixes — `Dash`, `QmDash`, `PType`, `OrdSess`, `NewIns`, `InsEdit`, `QaEdit`,
`Ng`, `Appr`, `Notif`, `Hist`, `Rpt`, `Tpl`, `Admin`.

Examples: `conDashNav`, `galHistRows`, `btnApprSign`, `bdgInsEditStatus`,
`cmbNewInsPo`.

**This matters most for the blocks that repeat on every screen** — the nav bar, topbar,
bell, and status chips. Each screen instantiates its own under its own prefix.

Never ship `Button1` or `Label2`.

## Cross-Screen Contracts

### Navigation

Per-role item lists and order are in
[../04-design-system/03-screen-inventory.md](../04-design-system/03-screen-inventory.md)
§Navigation, taken from `navByRole` (`src/App.tsx:961-968`).

Rules:

- The nav block is **identical on every screen**: same destinations, same order, no extra
  brand or label injected into one screen's copy.
- Width formulas must fit the narrowest target the screen claims to support.
- `ModernButton` rows for cross-screen navigation. `ModernTabList` **only** for panels
  within one screen — Admin's four tabs, the notification read/unread filter.
- `inspection`, `qa-inspection` and `ng` never appear in the menu. The editors highlight
  their parent entry.
- A disallowed route silently redirects to the role's landing screen and **drops the
  record id**. It never shows an error — the only way to request one is a stale link or a
  role change.

### Shared state expectations

| Contract | Detail |
| --- | --- |
| `varSelectedId` | Set immediately before `Navigate()`, read in `OnVisible`. Cleared on redirect. |
| Deep-link presets | `history-filter:<preset>` from dashboard tiles and notifications (`src/App.tsx:87-97`) |
| Notification target | `bvnv2_target` names the destination **screen only**; the record is in `bvnv2_inspectionid` or `bvnv2_ngcaseid` |
| Order session header | Snapshotted at session start — Part No., Quantity, customer, template version, sampling target. Consecutive units of one order must not drift. |
| Role | Read from `bvnv2_userprofile`, never from a client-side guess |

### Route access

Access is re-evaluated on every render in the mockup, not only at navigation time. Canvas
has no equivalent hook, so enforce it in two places: gate the `Navigate()` call, **and**
gate the screen's own `OnVisible` with a redirect. A role change mid-session must not
leave a forbidden screen open.

## YAML Conventions

- **Every property value is a formula and starts with `=`.** `Text: ="Xác nhận"`, not
  `Text: "Xác nhận"`.
- **Multi-line formulas** use a YAML block scalar:

  ```yaml
  OnSelect: |
      =Set(varSelectedId, ThisItem.bvnv2_inspectionid);
       Navigate(ScrInspection)
  ```

- **Vietnamese strings** are UTF-8 and quoted normally. Do not escape the diacritics.
- **A string containing an apostrophe** doubles it: `="Đã ký"` is fine; a single quote
  inside a double-quoted Power Fx string needs no escape, but an identifier containing a
  space needs single quotes: `Font.'Segoe UI'`.
- **Record literals** use `{ }` with unquoted field names:
  `={ bvnv2_unitserial: "GBX-260824-101", bvnv2_poquantity: 100 }`.
- **Never invent an enum type name.** `describe_control` prints the exact name on the
  `Enum name:` line. Copy it verbatim. Enum names do not follow from control names —
  `Badge.Appearance` is actually `BadgeCanvas.Appearance`, and `ModernDropdown.Appearance`
  is just `Appearance`.
- **An enum member starting with a digit must be quoted**: `DecimalPrecision.'1'`, never
  `DecimalPrecision.1`, which fails with `Expected operator` rather than a name error.
- **Copy control creation keywords verbatim** from `describe_control` — the `Control:`
  value and every required `ComponentName`, `ComponentLibraryUniqueName`, `Variant` and
  `Layout`. `list_controls` gives you the name to query; it is not the authority for
  authored YAML. Never strip or normalise these values.
- **Never edit `_EditorState.pa.yaml`.** Studio owns it.
- Reuse `Screen1.pa.yaml` for the landing screen in CREATE mode and set
  `App.StartScreen: =Screen1`.

## Copy Conventions

The Canvas planner writes UI text and will get this wrong without an explicit rule.

The app is Vietnamese — `index.html` is `<html lang="vi">`, dates go through
`Intl.DateTimeFormat("vi-VN", …)` (`src/App.tsx:1872`, `:5267`). But it follows a
consistent **bilingual pattern**:

- **Eyebrow / kicker: English, uppercase.** `"WORKFLOW INBOX"`,
  `"QUALITY MANAGER · AUDIT"`, `"NON-CONFORMITY"`, `"QUALITY ANALYTICS"`,
  `"CHECKLIST ADMINISTRATION"`, `"SYSTEM ADMINISTRATION"`, `"TRACEABILITY"`,
  `"CONFIRMATION AUDIT"`, `"SUPERVISOR"`.
- **Page title: Vietnamese.** `"Thông báo nghiệp vụ"`,
  `"Dashboard & báo cáo chất lượng"`, `"Xác nhận phiếu kiểm tra"`,
  `"Chọn loại sản phẩm kiểm tra"`, `"Quản lý mẫu checklist"`,
  `"Người dùng, vai trò & cấu hình"`.
- **Panel heads repeat it in miniature**: Vietnamese `h2` over an English subtitle that
  CSS uppercases. `src/App.tsx:1969-1970` — `Công việc gần đây` over `Recent inspections`.
- **Checklist points are stored bilingually** — `nameVi` / `nameEn`
  (`src/types.ts:101-102`), rendered as bold Vietnamese over `code · nameEn`
  (`src/App.tsx:3367-3370`). Both go on screen.
- **Domain vocabulary stays English inside Vietnamese sentences**: `Pass`, `Fail`, `NG`,
  `Shipment OK`, `Production Order`, `Part No.`, `Serial`, `Quantity`, `Supervisor`,
  `Line`, `Shift`, `R1`/`R2`.
- **`·` is the universal separator** in secondary text — `{productType} · {partId}`,
  `"Operator · R2"`, `"Đã đối chiếu · Chờ Supervisor"`.
- **`→` terminates every "go there" affordance** — `"Mở →"`, `"Xem tất cả →"`.
- **Validation messages are Vietnamese and templated** (`src/domain.ts:184-215`):

  ```ts
  `Mục ${item.no}: chưa chọn kết quả`
  `Mục ${item.no}: Fail phải có ghi chú`
  `Mục ${item.no}: Fail bắt buộc phải có ít nhất 1 ảnh`
  `Mục ${item.no}: tối đa ${maxPhotos} ảnh`
  `Tổng quan sản phẩm: bắt buộc phải có ít nhất 1 ảnh`
  ```

  In Power Fx:

  ```powerfx
  $"Mục {ThisItem.bvnv2_pointno}: Fail bắt buộc phải có ít nhất 1 ảnh"
  ```

**The rule:** never translate an existing string, never invent an English label where the
pattern calls for Vietnamese, and reuse `StatusLabel()` / `RoleLabel()` /
`NotificationTypeLabel()` rather than writing fresh copy.
[../01-technical/03-domain-rules-reference.md](../01-technical/03-domain-rules-reference.md)
holds every rule's exact refusal message. Use those strings verbatim.

## Accessibility

The mockup already did this work; carry it across rather than retrofitting.

| Mockup | Canvas |
| --- | --- |
| `aria-label` on 16+ controls | `AccessibleLabel` |
| `aria-hidden` on every icon | Leave icons out of the tab order; label the text |
| `aria-pressed` on Pass/Fail | Selected state via `Fill` + `AccessibleLabel` |
| `role="progressbar"`, `aria-valuemin/max/now` | `Progress` control |
| `aria-live` / `aria-busy` on evidence upload | `Live: =Live.Polite`, `=Live.Assertive` on failures |
| `role="alert"` on `.persistence-alert` | `Live: =Live.Assertive` |
| 44px minimum tap target | `szTouch` — hard floor on every interactive control |

Give every content and input control an `AccessibleLabel` and every interactive gallery a
`TabIndex` **while designing it**. Nothing downstream adds them, and retrofitting across a
finished screen is far more work than writing them in place.

Contrast is handled by the four-part ramp: a `-text` value on its own `-bg` passes. Break
the pairing and it stops passing.

## Rules That Must Survive the Port

The ten rules from [../README.md](../README.md), restated as Canvas acceptance criteria.
The planner is graded on Action Contracts, so each names a control, an event, and an
observable result.

| # | Rule | Canvas acceptance criterion |
| --- | --- | --- |
| 1 | Operator inspects every unit; QA inspects a sample. Neither sees the other's answers. | The checklist Gallery filters to `bvnv2_inspectionid = ` the current record only. No screen renders the counterpart's `bvnv2_inspectionresult` rows before cross-check. Enforce in the **data source filter**, not `Visible`. |
| 2 | Records pair by PO + Serial + round, whoever submits first. | Submit writes `bvnv2_inspectionuniquekey`; pairing reads it. Never pair on record creation order. |
| 3 | Cross-check runs as soon as both are submitted; the conclusion is recorded immediately. | Server-side (flow or plug-in), not in `OnSelect`. The observer is `bvnv2_crosscheckoutcome` on both rows, visible as a chip without a refresh. |
| 4 | NG opens on disagreement **or** on any failure. | Two people agreeing a unit is defective is still a defective unit. The NG-creation condition is `Mismatched OR MatchedFail` — never `Mismatched` alone. |
| 5 | A Supervisor signature certifies the inspector did the work; it is not a quality approval. | Button label and any confirmation copy say *xác nhận*, never *duyệt* or *approve*. No Approve/Reject pair — one confirm plus a transfer path. |
| 6 | An NG case is invisible until both Supervisors have confirmed that round. | The `ScrNgCases` gallery's data source filter requires both `bvnv2_supervisorsignedat` values. A deep link must not reveal it either — gate `OnVisible`. |
| 7 | Shipment OK requires identical records, all Pass, and both confirmations. | Set server-side. No `Patch()` from a screen may write `ShipmentOK`. The observer is the status chip on the record. |
| 8 | Every failure needs a note and a photo; every submission needs an overall product photo. | Submit is `DisplayMode.Disabled` until `validateResults` passes. On attempt, show the exact Vietnamese message. Both the per-point and the overall rule are enforced. |
| 9 | `PO + Part No.` is the order line; a Production Order may carry several Part Nos., each with its own quantity (FR-10). | Part No. is a **combo box over the values already on that PO**, with free text only when starting a new line. Quantity and the rest of the header are `DisplayMode.View` once the chosen line has any inspection, with `.locked-note` copy explaining why. |
| 10 | Nothing is deleted. | Drafts cancel, records void, catalogues deactivate, evidence archives. **No screen in this app has a delete affordance.** Do not add one. |

### Action Contract requirements

Every mutation needs a **bound, in-viewport receipt** — the changed record rendered with
its new values, not a toast and not a row somewhere further down a list. For create and
edit, every user-entered or user-selected field in the write set must appear in a
readable, labelled receipt binding.

The high-value contracts, each needing its own row and its own reachable entry point:

- Create draft (Operator), create draft (QA) — separate, different sampling rules
- Save draft / autosave
- Cancel draft (releases the business key)
- Submit with signature — the validation gate
- Supervisor confirm with signature
- Transfer pending approval (with reason, audited)
- Start re-inspection round N+1
- Publish / archive a checklist version
- Activate / deactivate a user, line or shift
- Export CSV, print/PDF

Do not collapse these into vague combined rows, and do not infer universal CRUD for
supporting entities — the domain does not have it.

### Functional test seeds

Use the mockup's own seed values so scenarios are deterministic:

PO `PO-GB-2026-301`, Part `GB-120-PL-STD` (*Planetary gearbox*, customer `Siemens`),
Serial `GBX-260824-101`. Users `OP001`, `QA001`, `SUP001`, `SUPQA001`, `QM001`, `ADM001`.
Lines `L01`–`L12`, shifts `S1`–`S3`. Sampling: GearBox 100%, Motor 10%, GearMotor 100%.
`maxPhotos: 3`, `maxOverallPhotos: 6`, `approvalEscalationHours: 8`.

Filter scenarios need at least two matching records and one non-matching record.
