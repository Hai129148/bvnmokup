# Design System — Component Patterns

Every recurring UI block in the mockup, what it is made of, and the Canvas control it maps
to. Token names are those defined in [01-design-tokens.md](01-design-tokens.md).

**Every pattern here must be responsive at all four size tiers.** Each one has a required
per-tier behaviour in
[04-responsive-rules.md](04-responsive-rules.md) §6, and that table is normative — a
pattern that only works at the width it was authored at is not implemented.

The rule that governs this whole document: **prefer the modern semantic control over an
assembly of primitives.** `ModernCard`, `Badge`, `Avatar`, `Progress` and `ModernTabList`
carry built-in behaviour and visual consistency that a `GroupContainer` + `Label` +
`Rectangle` stack has to fake. Run `list_controls` and `describe_control` before authoring;
never guess a property name or an enum name.

## 1. Shared React primitives

These are already factored in `src/App.tsx`, so each maps to exactly one Canvas control or
one reusable pattern.

| Component | `App.tsx` | Renders | Canvas |
| --- | --- | --- | --- |
| `Icon` | `:125` | Unicode glyph in `<span class="icon" aria-hidden>` | `ModernText` — see §2 |
| `StatusChip` | `:155` | `status status-{status}` pill | `Badge` — see §5 |
| `InspectionWorkflowStatus` | `:160` | Two chips side by side | Two `Badge` in a horizontal `GroupContainer` |
| `SupervisorConfirmStatus` | `:210` | Confirmed / waiting chip | `Badge` |
| `Empty` | `:220` | `◇` glyph over a message | `GroupContainer` + two `ModernText` |
| `PageHead` | `:228` | Eyebrow + title + leading + actions | `GroupContainer` — see §3 |
| `Field` | `:254` | Label / control / hint | `GroupContainer` — see §7 |
| `Modal` | `:271` | Scrim + `min(520px,100%)` panel | Overlay pattern — see §9 |
| `AppDialogProvider` / `useAppDialog` | `:317` / `:379` | Promise-based confirm/prompt | One shared dialog container + context variables |
| `ConfirmSignoffModal` | `:385` | Identity, timestamp, statement, one Confirm button | Overlay + `ModernText` + two `ModernButton` — see §11 |
| `PhotoCapture` | `:527` | Capture button, previews, sync status | `AddMediaButton` + `Gallery` — see §10 |
| `UserAvatar` | `:823` | Initials fallback or `<img>` | `Avatar` |
| `Stat` | `:2356` | Tone tile: `navy` / `amber` / `red` / `green` | `ModernCard` — see §4 |
| `Quick` | `:2398` | Row button, `40px 1fr 18px` grid | `Gallery` row or `ModernCard` |
| `InfoRow` | `:3290` | Label left / bold value right | Horizontal `GroupContainer`, two `ModernText` |
| `ChecklistEditor` | `:3307` | The 16-point editor, shared Operator/QA | `Gallery` — see §6 |

`ChecklistEditor` being a single component used by both Operator and QA is a deliberate
architectural choice recorded in the root `README.md:60-67`: *"khi chuyển sang Canvas chỉ
cần một component library component chứa gallery điểm kiểm tra"*. Build it once as a
component-library component and instantiate it on both editor screens. Do not fork it.

## 2. Icons — a Unicode glyph map, not an icon font

`src/App.tsx:125-153` maps names to literal characters. There is no icon font, no SVG
library, no image asset.

| Name | Glyph | Used for | Canvas |
| --- | --- | --- | --- |
| `dashboard` | `▦` | Nav — Tổng quan | `Icon.Home` |
| `add` | `+` | Nav — Kiểm tra | `Icon.Add` |
| `checklist` | `☑` | Nav — Phiếu kiểm tra | `Icon.CheckBadge` |
| `qa` | `◎` | Nav — Kiểm tra QA | `Icon.Waypoint` |
| `ng` | `⚠` | Nav — Quản lý NG | `Icon.Warning` |
| `approval` | `✓` | Nav — Xác nhận phiếu | `Icon.Check` |
| `history` | `↺` | Nav — Lịch sử | `Icon.History` |
| `reports` | `▥` | Nav — Báo cáo | `Icon.BarChart4` |
| `templates` | `▤` | Nav — Mẫu checklist | `Icon.Items` |
| `admin` | `⚙` | Nav — Quản trị | `Icon.Settings` |
| `logout` | `↪` | Sign out | `Icon.Logout` |
| `bell` | `♢` | Notification bell | `Icon.Bell` |
| `menu` | `☰` | Mobile drawer toggle | `Icon.Hamburger` |
| `search` | `⌕` | Search affordance | `Icon.Search` |
| `back` | `←` | Back navigation | `Icon.Back` |
| `close` | `×` | Modal close | `Icon.Cancel` |
| `photo` | `▧` | Evidence capture | `Icon.Camera` |
| `scan` | `⌗` | Serial scan | `Icon.Scan` |
| `sign` | `✎` | Signature | `Icon.Edit` |
| `download` | `⇩` | CSV / PDF export | `Icon.Download` |
| *(fallback)* | `•` | Unknown name | — |

**Decision: use the built-in Canvas `Icon` control for all twenty, not the literal
characters.** The glyphs were chosen because a React mockup could not assume an icon font;
Canvas ships a full icon set with consistent metrics and colouring via the `Color`
property. Reproducing `▦` as `ModernText` would inherit the font's own baseline and sizing
quirks and would look worse, not more faithful.

Verify each `Icon.*` name with `describe_control` before use — the enum member list is
authoritative and these mappings are the intent, not a guarantee that every name exists
verbatim.

Every icon carries `aria-hidden` in the mockup because it is always paired with a text
label. Keep that: set `AccessibleLabel` on the *label*, not the icon, and leave the icon
out of the tab order.

## 3. App shell

```text
.app-shell
├── .topbar          fixed, height szTopbar (68), fill clrNavy950
│   ├── .menu-btn    mobile only, below 900px
│   ├── brand
│   └── bell + profile button
├── .sidebar         fixed, width szSidebar (232), fill clrNavy900
│   └── nav items, role-filtered
└── .main-content    padding 102px / spc32 / spc48, margin-left szSidebar,
                     max-width 1700
```

Below 900px the sidebar becomes a drawer: `.menu-btn` appears, `.sidebar.open` slides in,
`.drawer-shade` scrims the content, and `.user-mobile` exposes the profile block that
normally lives in the topbar.

**The drawer is specified in full in
[04-responsive-rules.md](04-responsive-rules.md) §7** — per-tier widths, the hamburger, the
scrim, nav item styling, the three required close paths, and the naming rule for the
fourteen copies. It is the most repeated responsive block in the app; do not improvise it
here.

**Canvas.** The topbar and sidebar become two fixed `GroupContainer` controls with
`ManualLayout` positioning at the screen root; the content region is a third container
with `AutoLayout` vertical and `LayoutOverflowY: =LayoutOverflow.Scroll`. Canvas screens
do not scroll on their own — without that property everything below the fold is
unreachable.

The drawer needs an app-level variable, not a screen-local one, because the toggle lives
in the topbar and the target is the sidebar. Use one `varNavOpen` and drive both `Visible`
and the content container's `X` — and reset it on every `Navigate()`, or the destination
screen opens with its own drawer already covering the content.

`max-width: 1700` has no Canvas equivalent as a property. Express it as a formula on the
content container: `Width: =Min(Parent.Width - szSidebar, 1700)` and centre the remainder.

**Nav is app-wide and must be identical on every screen** — same destinations, same order,
no screen injecting an extra item or a screen-specific brand. The per-role item lists are
in [03-screen-inventory.md](03-screen-inventory.md) §Navigation.

## 4. Panels, cards and accent bars

`.panel` (`src/styles.css:212-216`) is the universal container and is deliberately plain:

```css
background: var(--clr-surface);
border: 1px solid var(--clr-border);
border-radius: var(--rad-md);
```

`.panel-head` sits inside it: `min-height: 68px`, bottom border, an `<h2>` in Vietnamese
over an uppercase English `<p>`, and an optional right-aligned action.

**Canvas: `ModernCard`.** This is the right primitive for anything card-shaped —
`GroupContainer` cannot be clicked and requires workarounds to match what `ModernCard`
gives natively.

Two mandatory precautions with `ModernCard`:

1. **Set `Image` explicitly**, to `=Blank()` if there is no image. An unset `Image` renders
   a stock photo.
2. **Set every text slot you display.** An unset `Subtitle` or `Description` renders the
   literal words "Subtitle" and "Description".
3. Do not display Title + Subtitle + Description in a card shorter than `Height: 180`.
   The Canvas QA check `QACHK-CARD-PLACEHOLDER` exists for exactly this and the content
   clips.

Where a panel is a pure layout surface with a heading and arbitrary children — which is
most of them here — a `GroupContainer` with `Fill: =clrSurface`,
`BorderColor: =clrBorder`, `BorderThickness: =1` and the four radius corners at `radMd` is
the correct choice, and `ModernCard` is not. Use `ModernCard` where the block is a
*record* the user clicks.

### Accent-bar variants

A coloured rule is the app's main way of typing a surface:

| Pattern | Rule | Colour source |
| --- | --- | --- |
| `.stat-card` | 3px **top** border | Tone: navy / amber / red / green |
| `.hero-strip`, `.order-session-card`, `.product-banner`, `.info-note` | 3–5px **left** border | Context |
| `.check-item.has-fail` | 4px **left** border | `clrDanger` |
| `.template-selector > button` | 3px **top** border | `TypeColor(productType)` |

Canvas `BorderThickness` is uniform on all four sides, so a single-edge rule needs a
separate 3–4px `Rectangle` positioned on that edge inside the container, or a
`GroupContainer` whose `Fill` is the accent with the content container inset. Use the
`Rectangle` approach — it is one control and reads clearly in the tree.

## 5. Status badges

`.status` base (`src/styles.css:1332-1342`): inline-flex, `padding: spc4 spc8`,
`border-radius: radPill`, `font-size: fntCaption` (10), `font-weight: 800`, default
`clrSurfaceAlt` on `clrTextTertiary`.

**The class name mirrors the TypeScript enum exactly** — `` className={`status status-${status}`} ``
at `src/App.tsx:157` works with zero mapping because `.status-Draft`,
`.status-CrossCheckFailed` and `.status-PendingSupervisorConfirmation` are spelled in
PascalCase to match `InspectionStatus`.

| Status | Background | Text |
| --- | --- | --- |
| `Draft` | `clrSurfaceAlt` | `clrTextTertiary` |
| `Cancelled`, `Archived` | `clrBorderSubtle` | `clrTextTertiary` |
| `Voided` | `clrBorderSubtle` | `clrTextTertiary` |
| `Submitted` | `clrSelected` | `clrAccentStrong` |
| `CrossCheckFailed` | `clrDangerBg` | `clrDangerText` |
| `PendingSupervisorConfirmation` | `clrWarningBg` | `clrWarningText` |
| `ShipmentOK` | `clrSuccessBg` | `clrSuccessText` |

Secondary chip families follow the same ramps: `.workflow-pair` (`waiting` = selected,
`matched` = success, `ng` = danger), `.workflow-supervisor` (`pending` = warning,
`confirmed` = borderSubtle), `.supervisor-confirm-status` (`waiting` = warning,
`signed` = success).

**Canvas: `Badge`.** Note two traps confirmed by the platform, not guessed:

- `Badge`'s enum type is `BadgeCanvas.Appearance`, **not** `Badge.Appearance`. Enum names
  do not follow from control names. Read the `Enum name:` line from `describe_control` and
  copy it verbatim.
- `Badge` is the one control where the text properties are `FontColor` and `FontSize`. On
  every other modern control they are `Color` and `Size`.

Drive the colour from a named formula keyed on the status string rather than a chain of
nested `If()`:

```powerfx
StatusBg(s: Text): Color =
    Switch(s,
        "Submitted", clrSelected,
        "CrossCheckFailed", clrDangerBg,
        "PendingSupervisorConfirmation", clrWarningBg,
        "ShipmentOK", clrSuccessBg,
        "Cancelled", clrBorderSubtle,
        "Voided", clrBorderSubtle,
        clrSurfaceAlt);
```

Pair it with a matching `StatusText()` — never set one without the other, per the 4-part
ramp rule.

**Naming inconsistency to resolve.** The codebase uses two casings: `.status-Draft`
mirrors the enum, while `.ng-state.open` and `.version-draft` are lowercased from
`.toLowerCase()`. **For the Canvas build, always compare against the enum's exact
PascalCase string.** Dataverse choice labels are what you will actually be matching, and
lowercasing is an extra transformation that only creates a place for a typo to hide.

## 6. The checklist point row

The densest and most important surface in the app. `.check-item`
(`src/styles.css:1632-1641`):

```css
background: var(--clr-surface);
border: 1px solid var(--clr-border);
border-radius: var(--rad-md);
margin-bottom: var(--spc-8);
padding: var(--spc-16);
display: grid;
grid-template-columns: 40px 1fr;
gap: var(--spc-12);
```

`.check-item.has-fail` adds a 4px left `clrDanger` rule.

Structure: a 40px `.item-no` badge, then the content column containing the Vietnamese
name in bold over `code · nameEn` (`src/App.tsx:3367-3370`), a `Bắt buộc ảnh` tag when
`photoRequired`, the Pass/Fail buttons, and — conditionally — the note field and photo
row.

### Pass / Fail buttons

`.result-buttons button` (`src/styles.css:1706-1739`): `min-width: 68px`, `height: 34px`,
`border-radius: radSm`, `font-size: fntLabel`, `font-weight: 800`, unselected on
`clrSurface`/`clrTextTertiary`. Selected states use the full ramp:

| State | Background | Border | Text |
| --- | --- | --- | --- |
| `.selected.pass` | `clrSuccessBg` | `clrSuccessBorder` | `clrSuccessText` |
| `.selected.fail` | `clrDangerBg` | `clrDangerBorder` | `clrDangerText` |
| `.selected.na` | `clrBorderSubtle` | `clrBorderStrong` | `clrTextSecondary` |

Below 640px they lose `min-width` and take `flex: 1` (`src/styles.css:4318-4320`), so each
fills half the row.

**Canvas.** This is a `Gallery` over the checklist points. Three rules:

1. **`Gallery` is a Classic control and positions template children absolutely.** A row
   authored at desktop width stays at desktop width everywhere. Put exactly one
   AutoLayout `GroupContainer` in the template and build the row inside it.
2. Pass/Fail are two `ModernButton` controls whose `Fill` / `BorderColor` / `Color` are
   driven by `ThisItem`. They are **not** a `ModernRadio` — the mockup's selected state is
   a filled button and re-clicking the same value is a no-op, which `transitionItemResult`
   (`src/domain.ts:222`) depends on.
3. The note field and photo row use `Visible` bound to the result being `Fail`. This is
   already how the mockup works and the root `README.md` calls it out as the intended
   Canvas mapping: *"ghi chú và ảnh Fail dùng thuộc tính `Visible`"*.

`.item-no` at 40px and the 34px result buttons are both **below the 44px tap floor**. The
buttons are borderline acceptable because they sit in a 68px-wide target, but in Canvas
raise the row's interactive controls to `szTouch` (44). The mockup gets away with it on a
mouse; a gloved hand on a shop-floor tablet will not.

`TemplateSize` must fit the tallest state — a `Fail` row with a note field and a photo
strip, not a collapsed `Pass` row. The Canvas QA check
`QACHK-GALLERY-ROW-FITS-CONTENT` tests this.

## 7. Forms

`.field` (`src/styles.css:308-318`) is a `<label>` wrapping: a `<span>` label at
`fntBody`/`750`/`clrTextSecondary` with `spc8` below, the control, then an optional
`<small>` hint.

Inputs are `height: var(--sz-input)` — **46px**, above the tap floor. `.form-grid` is
two-column; `.form-actions` bleeds `-24px` to the panel edge and right-aligns.

Filter surfaces: `.filterbar`, `.labeled-filterbar`, `.filter-control`,
`.filter-search-control`, `.clear-filter-button`. Specialised inputs:
`.serial-input-row` with a `.btn.scan` trailing button, `.po-combobox` with
`.po-suggestions`, and `.segmented` (a pill segmented control with an `.active` member).

**Canvas control selection — match the interaction to the data, not the fashion:**

| Mockup control | Canvas | Why |
| --- | --- | --- |
| Text input | `ModernTextInput` | — |
| `<select>` over a short static list (product type, shift, line, status) | `ModernRadio`, or a `ModernDropdown` that commits on click | A short required choice must take **one** tap |
| `.po-combobox` with suggestions | `ModernCombobox` | Large searchable set — the one place searching is right |
| `.segmented` | `ModernTabList` | In-screen panel switching, selection state built in |
| Date range `Từ ngày` / `Đến ngày` | `DatePicker` ×2 | — |

Never pick `ModernCombobox` for a short list just because it is modern. Typing to filter
three options is worse than tapping one of three, and the Canvas QA guidance is explicit
about it.

`.form-actions` right-alignment: an AutoLayout horizontal container with
`AlignInContainer: =AlignInContainer.End`. The `-24px` bleed is a CSS trick to reach the
panel edge — in Canvas just set the container's padding to zero on that edge.

## 8. Tables and list rows

Always `.table-wrap` (`overflow-x: auto`) wrapping a bare `<table>`. Global styling at
`src/styles.css:1290-1331`: sticky `th` on `clrCanvas`, uppercase `fntCaption` with
`0.6px` letter-spacing; `tbody tr:hover` on `clrCanvas`; a `.row-link` `"Mở →"` button in
the last column.

### The two-line cell

The single most repeated idiom in the app: `td b` (primary value, bold) stacked over
`td small` (muted meta). It appears in every table and in `.quick` rows.

**This does not port as one control.** In Canvas it is two `ModernText` controls in a
vertical `GroupContainer` inside the Gallery template — the bold value at `fntBody`/Bold/
`clrTextPrimary`, the meta at `fntCaption`/Normal/`clrTextMuted`. A naive port collapses
it into a single label and loses the hierarchy that makes these tables scannable.

**Canvas: `Gallery`, not a table.** Canvas has no table control. Every one of these
becomes a `Gallery` with one AutoLayout `GroupContainer` in the template, per §6 rule 1.
The sticky header becomes a separate non-scrolling `GroupContainer` above the Gallery,
with column widths driven by the same `FillPortions` values as the row — otherwise the
header and body drift apart at any width you did not author at.

Horizontal scroll (`overflow-x: auto`) has no Canvas equivalent inside a Gallery. Drop
columns at narrow widths instead; see the density rules in
[../05-power-platform/01-authoring-guide.md](../05-power-platform/01-authoring-guide.md).

**Every row must render the canonical human-readable identity as full visible text.**
For an inspection that is the code (`OP-2026-0104`) and the serial. Initials, icons and
record IDs do not substitute.

## 9. Modals, overlays and alerts

`.modal-backdrop`: `rgba(5,18,32,.65)` — close to but not exactly `clrOverlay`; use
`clrOverlay` in Canvas and drop the one-off. Grid `place-items: center`.
`.modal`: `min(520px, 100%)`; `.modal.wide`: `min(720px, 100%)`. `.modal-actions` is
right-aligned. `.dialog-message` carries the prompt text.

`AppDialogProvider` (`src/App.tsx:317`) replaces `window.confirm` / `window.prompt` with
a promise-based dialog. Two kinds: `confirm` and `prompt`. The prompt's confirm button is
disabled while the input is empty.

**Canvas.** One overlay `GroupContainer` per screen at the top of the tree, `Visible`
bound to a context variable holding the pending request. Canvas has no promises: the
"resolve" step becomes the `OnSelect` of the confirm button running the deferred action
directly. That means the *caller* cannot be a generic helper — each dialog use site wires
its own confirm action. Budget for that; it is the single biggest structural difference
between the mockup's dialog model and Canvas.

Alerts: `.alert` plus `.error` / `.warning` / `.success`, and the specialised
`.persistence-alert` (with `role="alert"`), `.locked-note`, `.info-note`,
`.qm-audit-note`, `.expired-draft-panel`. All follow the 4-part ramp. In Canvas these are
`GroupContainer` + `ModernText` with `Live: =Live.Assertive` on anything that announces a
failure.

## 10. Evidence capture

`PhotoCapture` (`src/App.tsx:527`) renders `.photo-capture`, `.photo-button`,
`.photo-previews` and `.evidence-upload-status`. The status element carries `aria-live`
and `aria-busy` because uploads are asynchronous.

Limits come from config, not from the component: `maxPhotos: 3` per point and
`maxOverallPhotos: 6` overall (`src/data.ts:83-84`).

**Canvas.** `AddMediaButton` for capture and a horizontal `Gallery` for previews. The
`.approval-queue` has a comment at `src/styles.css:4138` recording exactly this intent for
its own list: *"Sang Canvas đây là một horizontal gallery."*

Evidence upload is the one place where Canvas alone is not enough — the file has to reach
SharePoint `lib_Evidence` and a metadata row has to land in `bvnv2_evidence`. That is a
Power Automate flow; see
[../05-power-platform/04-power-automate-guide.md](../05-power-platform/04-power-automate-guide.md)
§Evidence upload for the pattern and its failure modes.

## 11. Confirmation dialog — a plain modal, no pen input

**Resolved.** The `TODO(decide)` that used to sit here — free-hand signature or stamped
confirmation — was answered by BRD v0.3 (FR-08, FR-15): confirmation is a button press
that records the signed-in identity and the timestamp, *"not a drawn or captured signature
image"*. There is no pen input control anywhere in this app.

`ConfirmSignoffModal` (`src/App.tsx`) is an ordinary `Modal` (§9) containing:

| Element | Class | Content |
| --- | --- | --- |
| Identity block | `.confirm-identity` | Who is confirming (name · employee code), the timestamp being recorded, and their role. `clrNavy50` fill, `radMd` |
| Statement | `.dialog-message` | What the confirmation means, naming the unit or the inspector. For a Supervisor it says explicitly that this is not a quality approval |
| Actions | `.modal-actions` | Ghost **Quay lại**, success **Xác nhận** |

The confirm button uses the **Success** treatment from the Actions table in
[../05-power-platform/01-authoring-guide.md](../05-power-platform/01-authoring-guide.md)
— `clrSuccess` fill, `clrTextInverse` text — which that table already reserves for
"Sign / confirm".

**Canvas.** A `GroupContainer` overlay with `ModernText` for the identity and statement and
two `ModernButton`s. No pen input, no image handling, and **no evidence row** — the audit
trail is `bvnv2_inspectorid`/`bvnv2_submittedat` and
`bvnv2_approverid`/`bvnv2_supervisorsignedat` on the inspection itself. This is markedly
simpler than the pen-input path it replaces.

The copy must not say *duyệt* or *approve*: the confirmation attests that the work was
done, not that the product passed.

## 12. Charts — hand-built, no library

There is no chart library. Every visualisation is composed from divs, and the substitutes
were chosen specifically so they survive the port. The source comments say so directly.

| Pattern | Classes | Replaces | Canvas |
| --- | --- | --- | --- |
| Column trend | `.trend-columns`, `.trend-column` | A line chart | `Gallery` of `Rectangle`, `Height` proportional |
| Stacked share | `.product-mix-bar`, `.mix-legend`, `.mix-dot` | A pie chart | Horizontal AutoLayout, `FillPortions` per segment |
| Pareto | `.pareto-list`, `.pareto-row`, `.pareto-track`, `.pareto-rank` | — | `Gallery` + proportional `Rectangle` |
| Line issues | `.line-issue-chart`, `.line-issue-bar`, `.line-issue-group` | — | Grouped bars |
| Status distribution | `.status-overview-panel`, `.status-segment`, `.status-swatch` | — | Horizontal `FillPortions` |
| Quality columns | `.quality-column-chart` | — | Vertical bars |
| Score ring | `.score-ring` | A donut | **Replace with a stacked bar — see below** |
| Progress | `.insight-progress`, `.progress` | — | `Progress` control |

Series colours are fixed at `src/App.tsx:5060-5063`:

```ts
const productColors = ["var(--clr-navy-700)", "var(--clr-success)", "var(--clr-warning)"];
```

→ `clrNavy700`, `clrSuccess`, `clrWarning`. Three series, in that order. Do not introduce
a fourth colour; if a fourth series appears, group it as "Khác" in `clrTextFaint`.

Two source comments record the reasoning and should be honoured verbatim:

> `src/styles.css:2019-2021` — a bar chart replaces `<svg><path>` because *"Canvas App
> không vẽ được đường cong mượt"* (Canvas cannot draw smooth curves), and a column whose
> `Height` is proportional reproduces it exactly.

> `src/styles.css:2075-2077` — a stacked horizontal bar replaces `conic-gradient` because
> *"Canvas không vẽ được cung tròn; một hàng hình chữ nhật chia theo FillPortions thì
> tương đương một-đổi-một"* (Canvas cannot draw an arc; a row of rectangles split by
> FillPortions is equivalent one-for-one).

`.score-ring` is the one chart that **did not** get the treatment — it is still a
`conic-gradient` donut driven by `--score`. Apply the §2075 rule to it: replace with a
stacked bar or use the `Progress` control with `Shape` set from the `Progress.Shape` enum.
Do not attempt an arc.

## 13. Anti-patterns — what the mockup deliberately avoids

These are constraints the mockup already respects. Breaking one in the Canvas build means
the mockup is no longer a faithful specification.

**No pseudo-elements.** `src/App.tsx:2371-2372`:

> *"Chấm trang trí là phần tử thật, không phải `::after` — Canvas App không có
> pseudo-element, mọi thứ nhìn thấy được đều phải là một control."*

This is verified, not asserted: `grep -c "::before\|::after" src/styles.css` returns **0**
across 5,325 lines. Every decorative dot, arrow and rule is a real `<i>` element. In
Canvas, every visible thing is a control — there is no other option.

**No smooth curves.** `src/styles.css:2019-2021`. Bars, not lines.

**No arcs or conic gradients.** `src/styles.css:2075-2077`. `FillPortions`, not pies.

**No nested scroll regions.** `src/styles.css:2704-2707` — *"gallery lồng gallery là điều
cấm"* (a gallery inside a gallery is forbidden). The comment explains why: the user cannot
tell which region is scrolling and the 16-point list gets clipped in the middle. One
scroll container per screen, at the root.

**No hover-dependent flows.** Root `README.md:60-67`. Hover may enhance; it may never be
the only way to reach an action. Shop-floor tablets have no hover.

**No absolute tablet coordinates.** Same source: every screen uses containers and explicit
breakpoints. Do not author at 1440px and assume it scales — size with `Parent.Width` and
`FillPortions`, and reserve fixed pixels for icons, avatars and the structural `sz*`
values.

**No `color-mix()`, no gradients as data.** `color-mix()` appears once
(`.template-selector > button.active`) and is already broken there (see
[01-design-tokens.md](01-design-tokens.md) §7). Express blends as literal `RGBA()` alpha.

## 14. Cleanup notes

Do not port these forward.

**Dead CSS** — classes with no reference in `src/App.tsx`: `.compare-panel`,
`.compare-head`, `.compare-row`, `.copy-results`, `.qa-note`, `.mismatch-label`,
`.bar-chart`, `.breakdown`, `.priority`, `.audit-line`, `.scan-box`. They are leftovers
from an earlier comparison-screen design. Re-verify with a grep before deleting anything
in the mockup itself; for the Canvas build, simply ignore them.

**Unused tokens** — `--sz-sidebar-rail` (78) and `--sz-topbar-compact` (60) describe a
collapsed rail and compact topbar that were never built. There is no reference
implementation to match, so do not build them.

**Broken active state** — `.template-selector > button.active` references an undefined
`--type-color`. See [01-design-tokens.md](01-design-tokens.md) §7.

**Two status-class casings** — resolved in §5: match the enum's PascalCase.
