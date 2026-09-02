# Design System — Responsive Rules

**Every Canvas screen in this app must be responsive. This is a requirement, not a
preference, and no screen is exempt.**

The mockup already earned this. The root `README.md:60-67` commits to *"Mỗi màn hình dùng
container ngang/dọc và breakpoint rõ ràng; không phụ thuộc tọa độ tuyệt đối theo tablet"* —
explicit containers and breakpoints, never absolute tablet coordinates. `src/styles.css`
carries six breakpoints and per-screen reasoning comments. A Canvas build that fixes a
layout at one width discards work that has already been done, and ships an app that breaks
on the device its primary users actually hold.

This document is normative. §11 is a gate: a screen that does not pass it is not finished.

## 1. Why this is not negotiable here

| Role | Device | Consequence of a fixed layout |
| --- | --- | --- |
| Operator, QA | Shop-floor tablet, often portrait | The 16-point checklist clips mid-list; points cannot be answered |
| Supervisor | Tablet — the primary tablet user (`src/styles.css:4135`) | The three-pane approval screen collapses to one record with no way to reach the next |
| Quality Manager | Desktop, wide | Charts stretch into unreadable bands |
| Administrator | Desktop | Least affected — and the least of the traffic |

The two roles that generate almost all of this app's transactions work on tablets.
Authoring at 1440px and never re-checking is not a cosmetic defect here; it is the app not
working.

## 2. Prerequisites — set these first, or nothing else matters

In **Settings → Display**:

| Setting | Value | Why |
| --- | --- | --- |
| **Scale to fit** | **Off** | This is the switch. Left on, Canvas scales a fixed canvas like an image and every formula below becomes decorative. |
| **Lock aspect ratio** | **Off** | Only meaningful with Scale to fit on. |
| **Lock orientation** | **Off** | Shop-floor tablets rotate. |

With Scale to fit **on**, `Parent.Width` reports the design width forever, breakpoints
never fire, and the app looks right in Studio and wrong on the device. Turning it off is
the first action of the build, before any screen is authored.

`App.DesignWidth` / `App.DesignHeight` apply only to Scale to fit and are irrelevant once
it is off. Do not set them.

## 3. The breakpoint system

Canvas exposes breakpoints through `App.SizeBreakpoints` — a single-column table of three
numbers producing four size tiers, read back as `Parent.Size` (or `App.ActiveScreen.Size`).
The platform default is `[600, 900, 1200]`.

**Set it to match this app's real breakpoints:**

```powerfx
// App.SizeBreakpoints
[640, 900, 1180]
```

This is not an arbitrary adjustment — three of the mockup's six CSS breakpoints map
exactly onto the three platform values:

| Tier | `Parent.Size` | Width | CSS breakpoint | Layout |
| --- | --- | --- | --- | --- |
| Small | `ScreenSize.Small` | < 640 | `640px` | Phone. Single column, everything full-width |
| Medium | `ScreenSize.Medium` | 640–899 | `900px` | Tablet portrait. Single column, drawer nav |
| Large | `ScreenSize.Large` | 900–1179 | `1180px` | Tablet landscape / small desktop. Two columns, fixed sidebar |
| ExtraLarge | `ScreenSize.ExtraLarge` | ≥ 1180 | — | Desktop. Full multi-column as authored |

The remaining CSS breakpoints — `760`, `560`, `500` — are intermediate tweaks that fold
into the tier above them. Do not invent a fourth breakpoint to chase them; four tiers is
what the platform offers and it is sufficient.

The named formulas in
[../05-power-platform/01-authoring-guide.md](../05-power-platform/01-authoring-guide.md)
§Layout Strategy stay valid for a one-off threshold that does not align to a tier:

```powerfx
// App.Formulas
bpWide    = 1180;
bpDrawer  =  900;
bpStack   =  760;
bpCompact =  640;
```

Prefer `Parent.Size` for tier decisions and `bp*` only where a raw pixel comparison reads
more clearly.

**Read the tier live. Never store it.**

```powerfx
// Correct — re-evaluates on resize and rotation
Visible: =Parent.Size >= ScreenSize.Large

// Wrong — evaluated once; wrong the moment the tablet rotates
OnVisible: =Set(varIsWide, App.ActiveScreen.Width > 900)
```

A tier cached in an `OnVisible` variable is the single most common cause of a layout that
is correct in Studio and wrong in the hand.

Use `Parent.Width`, not `App.Width`. `App.Width` is the app viewport; `Parent.Width` is
what the control actually sits inside, which is what its size depends on.

Confirm `SizeBreakpoints`, `Size` and the `ScreenSize` enum spelling with
`describe_control` before authoring — enum names are copied verbatim, never reconstructed.

## 4. Container rules

**Every screen root is a container. No control is ever a direct child of the screen.**

```text
Screen
└── conXxxRoot            AutoLayout vertical
                          Width:  =Parent.Width
                          Height: =Parent.Height
                          LayoutOverflowY: =LayoutOverflow.Scroll
    ├── conXxxTopbar       fixed height szTopbar
    ├── conXxxBody         AutoLayout, LayoutDirection driven by Parent.Size
    │   ├── conXxxSidebar  Visible / Width driven by Parent.Size
    │   └── conXxxMain     FillPortions: =1
    └── conXxxOverlay      dialogs, Visible bound to state
```

1. **`AutoLayout` by default.** `ManualLayout` only for fixed chrome that genuinely does
   not reflow — topbar and sidebar — and even those size from `Parent.Width`.
2. **The screen root must scroll.** Canvas screens do not scroll on their own. Any screen
   holding a gallery, a form, or more than about three stacked sections needs
   `LayoutOverflowY: =LayoutOverflow.Scroll` on its root, or content below the fold is
   unreachable. Every screen in this app qualifies.
3. **One scroll container per screen.** `src/styles.css:2704-2707` is explicit —
   *"gallery lồng gallery là điều cấm"*, a gallery inside a gallery is forbidden, because
   the user cannot tell which region is moving and the 16-point list clips in the middle.
   Nested `LayoutOverflow.Scroll` is the same defect.
4. **Every horizontal row of more than two controls needs a reflow strategy** — either
   `LayoutWrap: =true` or `LayoutDirection` driven by `Parent.Size`. There is no third
   option and no exemption.
5. **Set `LayoutMinWidth` / `LayoutMinHeight`** on any child that must not be crushed — the
   320 minimum on the QM dashboard's right column, the 240 approval queue, the 260 form
   side panel. Without a minimum, `FillPortions` will shrink a panel until its labels wrap
   mid-word.

### Reflow idioms

```powerfx
// Direction: side by side when there is room, stacked when there is not
LayoutDirection: =If(Parent.Size >= ScreenSize.Large,
                     LayoutDirection.Horizontal,
                     LayoutDirection.Vertical)

// Wrap: a row of tiles that becomes a grid, then a column
LayoutWrap: =true
LayoutMinWidth: =240

// Presence: fixed sidebar at Large and above, drawer below.
// Width comes from NavW() — the drawer is wider than the desktop sidebar. See §7.
Visible: =Not(NavIsDrawer()) || varNavOpen
Width:   =NavW()
```

The navigation drawer is the one reflow that applies to every screen in the app. It is
specified in full in §7, including the hamburger, the scrim, the close paths and the
per-tier widths.

**Side panels stack *under* main content, never above.** When the approval detail or the
inspection summary collapses, the user's primary task must stay at the top of the screen.
Order children so the main column comes first in the tree.

## 5. Sizing — never a literal

**Never write `Width: =1120`.** Every layout dimension comes from one of:

| Form | Use |
| --- | --- |
| `=Parent.Width` | Fill the parent |
| `FillPortions: =n` | Share remaining space proportionally |
| `=Min(Parent.Width, 1700)` | Cap a content column on very wide screens |
| `=Parent.Width - szSidebar` | Account for fixed chrome |
| A `sz*` token | Fixed structural chrome only — sidebar 232, topbar 68, input 46, touch 44 |

Fixed pixels are legitimate for exactly four things: the `sz*` structural values, icons,
avatars, and the checklist step indicator. Everything else derives.

`max-width: 1700` on the content column becomes:

```powerfx
Width: =Min(Parent.Width - If(Parent.Size >= ScreenSize.Large, szSidebar, 0), 1700)
```

## 6. Per-pattern responsive specification

Every pattern in [02-component-patterns.md](02-component-patterns.md) has a required
behaviour at each tier. A screen is not finished until each pattern it uses behaves as
specified.

| Pattern | ExtraLarge ≥1180 | Large 900–1179 | Medium 640–899 | Small <640 |
| --- | --- | --- | --- | --- |
| App shell | Fixed 232 sidebar | Fixed 232 sidebar | Drawer + scrim | Drawer + scrim |
| Topbar | 68 tall, full chrome | 68 | 68, `menu` button appears | 68, title truncates |
| Stat tiles (4-up) | 4 across | 2 × 2 (`LayoutWrap`) | 2 × 2 | 1 column |
| Two-pane (`form`, `workspace`, `qa`, `template`) | Side by side | Side by side, right pane min 260 | Stacked, main first | Stacked |
| Three-pane (`approval`) | 240 / fill / 270 | Queue → horizontal strip | Horizontal strip | Horizontal strip |
| Product type cards (3-up) | 3 across | 3 across | 2 across | 1 column |
| NG cards (2-up) | 2 across | 2 across | 1 column | 1 column |
| Report grid (12-col) | Panels span 4/6/12 | Span 6/12 | Full width | Full width |
| Table → Gallery | All columns | Hide Line + Người thực hiện | Phiếu (serial as meta) + status + action | same |
| Checklist row | Buttons 68 wide | 68 | 68 | `FillPortions: =1`, half each |
| Filter bar | 6 cells across | 3 across | 2 across | 1 column |
| Form grid (2-col) | 2 columns | 2 columns | 1 column | 1 column |
| Modal | `Min(520, Parent.Width - spc32)` | same | same | Near-full width |
| Buttons | Auto width | Auto | Auto | `Width: =Parent.Width` |
| Page head | Eyebrow + title + actions in one row | same | Actions wrap under the title | Actions full width, title truncates |

The filter bar's cell counts are what the web grid produces (`src/styles.css:3016`,
`:4007`, `:4035`, `:5135`); in Canvas they fall out of `LayoutWrap` with a uniform
`LayoutMinWidth: =szFilterCell`, and the bar's **height always comes from
`FilterBarH()`** — never from a per-tier row table. See
[02-component-patterns.md](02-component-patterns.md) §7. The table column tiers switch at
1132, not at a `ScreenSize` boundary — see §8 of the same document.

### The approval queue — specified, not merely permitted

`src/styles.css:4135-4138` does not just allow this reflow, it prescribes it:

> *"Tablet doc: hang cho KHONG duoc an. An di thi Supervisor chi thay mot phieu va het
> duong chuyen sang phieu khac — ma Supervisor la nguoi dung tablet chinh. Chuyen thanh
> dai ngang cuon duoc, cao mot dong. Sang Canvas day la mot horizontal gallery."*

In tablet portrait the pending queue must **not** be hidden. Hiding it leaves the
Supervisor looking at one record with no route to the next — and the Supervisor is the
primary tablet user. It becomes a **one-line-tall horizontal scrolling Gallery**. The
comment names the Canvas control; build that one.

**Hiding a navigation affordance is never an acceptable reflow.** Relocate it.

## 7. The navigation drawer and the hamburger button

The sidebar is the only chrome that changes shape rather than merely resizing, and it does
so on **every screen**. It is specified here in full because it is the most repeated
responsive block in the app and the easiest to get subtly wrong.

### The decision that drives it

The drawer is **wider than the desktop sidebar** — 280 against `szSidebar` 232. That is not
an oversight. `src/styles.css:4020-4021`:

> *"Thiet bi chinh la tablet. O kho doc, menu thanh ngan keo day du nhan — day icon khong
> chu khong dung duoc khi dung mot tay tren chuyen."*
> (The primary device is a tablet. In portrait the menu becomes a full-label drawer — an
> icon-only rail cannot be used one-handed on the line.)

A collapsed icon rail was designed — `--sz-sidebar-rail: 78px` still sits in `:root` — and
then rejected. On a shop floor, one-handed and gloved, icons alone are not identifiable.
**Never substitute an icon rail for the drawer.** The labels stay.

### Behaviour by tier

| | ExtraLarge ≥1180 | Large 900–1179 | Medium 640–899 | Small <640 |
| --- | --- | --- | --- | --- |
| Sidebar | Fixed, open by default, collapsible | Fixed, open by default, collapsible | Drawer, off-canvas | Drawer, off-canvas |
| Width | `szSidebar` 232 | `szSidebar` 232 | **280** | **260** |
| Top edge | `szTopbar` 68 | 68 | 68 | `szTopbarCompact` 60 |
| Hamburger | **Visible** (collapses / expands sidebar) | **Visible** (collapses / expands sidebar) | **Visible** (opens / closes drawer) | **Visible** (opens / closes drawer) |
| Scrim | — | — | Visible when open | Visible when open |
| Content offset | 232 open / 0 collapsed | 232 open / 0 collapsed | 0 | 0 |
| Topbar profile block | In topbar | In topbar | **Moves into the drawer** | Moves into the drawer |
| Topbar context strip | Visible | Visible | Visible | **Hidden** |

Two details from the source that are easy to miss:

- **The topbar profile does not disappear — it relocates.** `.top-user` is hidden at ≤900
  and `.user-mobile` appears inside the drawer as a header block (avatar, name, role).
  Hiding it outright would leave a tablet user unable to see who they are signed in as, or
  to sign out. Relocation, not removal — the same rule as the approval queue in §6.
- **Below 640 the topbar itself shrinks** to `szTopbarCompact` 60, and the drawer and scrim
  both follow it (`src/styles.css:4147`, `:4161`, `:4168`). The drawer's top edge is not a
  constant.

### Structure

```text
conXxxTopbar                       ManualLayout, Height: =TopbarH()
├── btnXxxMenu                     hamburger — visible at every tier, toggles varNavOpen
├── conXxxBrand
└── conXxxTopActions               bell, profile (profile hidden below Large)

recXxxScrim                        Fill: =clrOverlay
                                   Visible: =varNavOpen && below Large
                                   Y: =TopbarH()  Height: =Parent.Height - TopbarH()
                                   OnSelect: =Set(varNavOpen, false)

conXxxSidebar                      AutoLayout vertical, Fill: =clrNavy900
                                   Y: =TopbarH()  Height: =Parent.Height - TopbarH()
                                   Width / Visible driven by tier
    ├── conXxxUserMobile           Visible only below Large
    ├── galXxxNav                  role-filtered nav items
    └── conXxxSidebarFoot          pinned bottom, sign out
```

The scrim sits **below** the sidebar in z-order and **below the topbar** in position. That
second point matters: `.drawer-shade` uses `inset: var(--sz-topbar) 0 0`, so the scrim
starts under the topbar and the hamburger stays reachable to close the drawer. A
full-viewport scrim would cover the very control the user reaches for.

Declare the sidebar after the scrim — Canvas z-order follows declaration order, and the
mockup's `z-index: 40` (sidebar) over `35` (scrim) has to hold.

### Formulas

```powerfx
// App.Formulas — the topbar height is not a constant below 640
TopbarH(): Number = If(Parent.Size <= ScreenSize.Small, szTopbarCompact, szTopbar);

// Is the sidebar a drawer right now?
NavIsDrawer(): Boolean = Parent.Size < ScreenSize.Large;

// Drawer width — wider than the desktop sidebar, deliberately
NavW(): Number =
    Switch(true,
        Parent.Size >= ScreenSize.Large,  szSidebar,   // 232, fixed
        Parent.Size =  ScreenSize.Medium, 280,
        260);                                          // Small
```

```powerfx
// btnXxxMenu — always visible; on desktop it collapses the sidebar, below Large it opens the drawer
Visible:  =true
Width:    =szTouch
Height:   =szTouch
OnSelect: =Set(varNavOpen, !varNavOpen)
AccessibleLabel: =If(varNavOpen, "Đóng menu", "Mở menu")

// conXxxSidebar — open by default at Large and above (set in OnVisible), closed below
Visible: =varNavOpen
Width:   =NavW()

// recXxxScrim
Visible:  =NavIsDrawer() && varNavOpen
OnSelect: =Set(varNavOpen, false)

// conXxxMain — offset only while a desktop sidebar is open; never for a drawer
X:     =If(Not(NavIsDrawer()) && varNavOpen, szSidebar, 0)
Width: =Min(Parent.Width - If(Not(NavIsDrawer()) && varNavOpen, szSidebar, 0), 1700)
```

`varNavOpen` is **app-level**, not a context variable: the toggle lives in the topbar and
the target is the sidebar, and on narrow widths they are separate container subtrees.

### Closing the drawer — three paths, all required

1. Tapping the scrim.
2. Tapping the hamburger again.
3. **Navigating** — in drawer mode only. This one is not optional and is the defect most
   likely to ship. At Large and above the sidebar is a persistent panel, so navigating must
   *not* collapse it; guard the reset with `NavIsDrawer()`.

Every screen carries its own copy of the shell, so `Navigate()` lands on a *different*
drawer control instance. If `varNavOpen` is still `true`, the destination screen opens with
its drawer already covering the content. Every nav item must reset it:

```powerfx
OnSelect: |
    =Set(varNavOpen, false);
     Navigate(ScrHistory, ScreenTransition.None)
```

Belt and braces: also `Set(varNavOpen, false)` in each screen's `OnVisible`.

### What does not port

`.sidebar` slides in with `transform: translateX(-100%)` → `0` over `0.2s`, carrying
`box-shadow: 8px 0 25px var(--clr-shadow)`.

Canvas cannot animate a property. Toggle `Visible` and accept the instant appearance — this
is consistent with the motion decision in
[01-design-tokens.md](01-design-tokens.md) §10, where the mockup's entire motion layer is
dropped rather than approximated. The drop shadow becomes `DropShadow.Heavy` on the drawer
container, the closest of the three available values.

### Nav item styling

Sidebar buttons are **not** the app's standard `.btn`. From `src/styles.css:828-869`:

| Property | Value |
| --- | --- |
| Height | `szInput` **46** — not `szTouch` 44; the taller value wins |
| Fill | `clrNavy900` |
| Border | 1px `clrNavy700`, `radMd` |
| Text | `clrBorder`, `fntBody` 12, left-aligned |
| Padding / gap | `0 spc12` / `spc12` |
| Icon chip | 22 × 22, `radSm`, fill `clrNavy800`, glyph `clrSelected` |
| **Active** fill / border / text | `clrNavy700` / `clrAccent` / `clrTextInverse` |
| **Active** icon chip | fill `clrSelected`, glyph `clrNavy800` |
| **Active** marker | 3px left rule in `clrFocus` |

The active marker is an inset box-shadow in CSS. Canvas has no inset shadow — use a 3px
`Rectangle` on the item's left edge with `Visible` bound to the active route, exactly as
[02-component-patterns.md](02-component-patterns.md) §4 handles every other accent rule.

`.sidebar-foot` is pinned to the bottom (`margin-top: auto`) with a top border in
`clrNavy700` and a full-width sign-out button. In AutoLayout that is a container with
`AlignInContainer: =AlignInContainer.End`, or a flexible spacer above it.

### Naming

Control names are unique across the whole app, so **every screen gets its own copy under
its own prefix**. This is precisely the case the Canvas naming rule calls out: two screens
may not both contain `conSidebar`.

`btnDashMenu` · `conDashSidebar` · `recDashScrim` · `galDashNav` — and
`btnHistMenu` · `conHistSidebar` · `recHistScrim` · `galHistNav`, and so on for all 14
prefixes in [03-screen-inventory.md](03-screen-inventory.md) §Screen prefixes.

Because it is copied 14 times, the drawer is the block most likely to drift. Verify it
app-wide, not screen by screen: same items, same order, same widths, same close paths.

## 8. Galleries — the biggest trap

`Gallery` is a Classic control and positions its template children **absolutely**. A row
authored at desktop width stays at desktop width at every size.

**Every Gallery template holds one AutoLayout `GroupContainer`, and the row is built
inside it.** The only other template children permitted are optional `rec*` primitives
declared *after* it — the 1 px row divider and the transparent hover overlay of
[02-component-patterns.md](02-component-patterns.md) §8. Both are full-template
rectangles sized from `Parent.TemplateWidth` / `Parent.TemplateHeight`, so they reflow
with the row. Nothing else.

```yaml
galHistRows:
  Control: Gallery
  Properties:
    Width: =Parent.Width
    TemplateSize: =If(Parent.Size <= ScreenSize.Medium, 92, 64)
  Children:
    - conHistRow:
        Control: GroupContainer
        Variant: AutoLayout
        Properties:
          Width: =Parent.TemplateWidth
          Height: =Parent.TemplateHeight
          LayoutDirection: =If(Parent.Size >= ScreenSize.Large,
                               LayoutDirection.Horizontal, LayoutDirection.Vertical)
```

`TemplateSize` must fit the **tallest** state the row can reach, not the state you happened
to author. For the checklist row that is a `Fail` with a note field and a photo strip, not
a collapsed `Pass`. Where the row reflows to vertical at narrow widths, `TemplateSize`
grows with it — drive it from `Parent.Size`.

The Canvas QA check `QACHK-GALLERY-ROW-FITS-CONTENT` tests this, and it fails silently:
the content is present, clipped.

A header row above a Gallery must use the **same `FillPortions` values** as the row, or
header and body drift apart at any width you did not author at.

Horizontal scrolling inside a Gallery has no Canvas equivalent. Drop columns per §6.

## 9. Text and touch

**Text does not reflow by itself.** Enable wrapping wherever a label can be long — record
descriptions, notes, notification messages, error text — and give the control room to grow.
Confirm the exact property with `describe_control`; it differs between `Label` and
`ModernText`.

Verify against the **longest realistic Vietnamese string**, never a short placeholder.
Vietnamese runs longer than English at the same information content and the diacritics need
vertical room. `"Đã đối chiếu · Chờ Supervisor"` is the status chip that breaks first.

**Do not shrink font sizes to make content fit.** The scale in
[01-design-tokens.md](01-design-tokens.md) §5 is already dense, and 9px and 10px are
display-only. Reflow instead.

**44px minimum tap target at every tier** (`szTouch`). Narrow screens make this harder and
more important — a gloved hand on a shop-floor tablet is the real input device. Where a row
of controls compresses, they go full-width rather than below 44.

A multiword action label directly under a vertical AutoLayout needs `Width: =Parent.Width`
or it clips — the Canvas QA check `QACHK-ACTION-LABEL-FIT`.

## 10. Orientation

Lock orientation is off, so every tablet screen must work in **both** orientations. A 10"
tablet is roughly 1280×800 landscape and 800×1280 portrait — the same device crosses from
Large to Medium on rotation, and the sidebar changes from a rail to a drawer mid-session.

Because the tier is read live from `Parent.Size`, rotation is handled automatically
**provided nothing was cached in a variable**. That is the practical reason §3's rule
matters.

Test rotation on `approval` (three-pane), `inspection` (checklist + summary) and `reports`
(12-column grid). Those three carry the layout risk.

## 11. Definition of done — the responsive gate

A screen is not complete until every line passes. Check at **1280, 1024, 768 and 375**, and
in both orientations at the tablet sizes.

- [ ] Scale to fit, Lock aspect ratio and Lock orientation are all **off** at app level
- [ ] `App.SizeBreakpoints` is `[640, 900, 1180]`
- [ ] No control is a direct child of the screen; there is a root container
- [ ] Root container has `LayoutOverflowY: =LayoutOverflow.Scroll`
- [ ] Exactly one scroll container on the screen — no nested scrolling
- [ ] No `Width` or `Height` is a bare literal except a `sz*` token, icon or avatar
- [ ] Every horizontal row of 3+ controls has `LayoutWrap` or a `Parent.Size` direction
- [ ] Every Gallery template has one AutoLayout container, followed only by optional `rec*` primitives (divider, hover overlay)
- [ ] `TemplateSize` fits the tallest row state, at every tier
- [ ] Every data gallery row tints on hover (`clrRowHover`) and opens its primary target on click; the overlay is not a tab stop
- [ ] `FillPortions` on every gallery column is a constant — never an `If()` — and the header row uses the same values
- [ ] Every filter bar's `Height` is `FilterBarH()` and no cell is clipped at 1280, 1024, 768 or 375
- [ ] No responsive decision is read from a variable set in `OnVisible`
- [ ] Every long-text control wraps and has room to grow
- [ ] Every interactive control is ≥ 44px at every tier
- [ ] Nothing clips, overlaps, or scrolls horizontally at 375px
- [ ] No navigation affordance is hidden by reflow — relocated, not removed
- [ ] The hamburger is visible at every tier: it collapses/expands the sidebar at Large and above and opens/closes the drawer below Large
- [ ] The drawer is 280 at Medium and 260 at Small — wider than the desktop sidebar, with labels, never an icon rail
- [ ] The topbar is `szTopbarCompact` 60 below 640, and the drawer and scrim follow it
- [ ] The scrim starts below the topbar, so the hamburger stays reachable
- [ ] The drawer closes on scrim tap, on hamburger tap, **and on every navigation**
- [ ] The topbar profile block relocates into the drawer below Large rather than disappearing
- [ ] Identity, status and the required action stay visible on every list row at 375px
- [ ] Rotation between portrait and landscape changes layout and nothing else

## 12. Failures to expect

| Symptom | Cause |
| --- | --- |
| Correct in Studio, wrong on device | Scale to fit left on |
| Correct at load, wrong after rotation | Tier cached in an `OnVisible` variable |
| Gallery rows keep desktop width forever | Template children placed directly, not inside one AutoLayout container |
| Row content clipped with no scrollbar | `TemplateSize` fitted to the shortest state |
| Content below the fold unreachable | Root container missing `LayoutOverflow.Scroll` |
| Panel labels wrap mid-word | `FillPortions` with no `LayoutMinWidth` |
| Header columns drift from body columns | Header not using the row's `FillPortions` |
| Four tiles squeeze into unreadable slivers | No `LayoutWrap` on the stats row |
| Supervisor cannot reach the next record | Queue hidden instead of relocated — §6 |
| Destination screen opens with the drawer covering it | `varNavOpen` not reset on `Navigate()` — §7 |
| Hamburger unreachable once the drawer is open | Scrim covering the full viewport instead of starting below the topbar |
| Drawer labels unreadable one-handed | An icon rail substituted for the full-label drawer — §7 |
| Signed-in user unidentifiable on tablet | Topbar profile hidden instead of relocated into the drawer |
| Buttons unusable with gloves | Controls allowed below `szTouch` when compressed |
| Last filter row clipped or a control cut in half | Container height estimated with a pitch that differs from a cell's `LayoutMinWidth`, or the bar's own padding left out of the formula |
| A gallery column renders blank at some widths | `FillPortions` driven by an `If()` — a conditional portion renders the cell at zero width |
| Row does not tint on hover | Overlay declared before the row container (not topmost), or an opaque hover fill blanking the text |
