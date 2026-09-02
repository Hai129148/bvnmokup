# Design System — Tokens

The visual language of the mockup is one flat token block at the top of `src/styles.css`
(`:root`, lines 1–80). Every group carries a comment naming its future Power Fx counterpart
— `(→ App.Formulas clr*)`, `(→ spc*)`, `(→ rad*)`, `(→ fnt*)`, `(→ sz*)` — so the naming for
the Canvas build is already decided and is not open for revision here.

66 tokens: 37 colour, 9 spacing, 4 radius, 8 font-size, 8 structural. 64 of them live in
`:root` (`--clr-row-hover` was added 2026-08-30); the two structural sizes `szFilterCell`
and `szScrollbar` are Canvas-only — they size things the web layout gets from flexbox and
the browser for free — and have no CSS custom property. A further 18 scoped custom
properties are declared lower down for variant theming; §7 covers those separately because
Canvas cannot express them at all.

> `tools/docs/doc.css` is a **different** design system. It styles the generated PDF
> documentation and its palette deliberately does not match the app. Never take a value
> from it.

## 1. Colour

Power Fx alpha is a 0–1 decimal, not a hex byte. Every colour below is opaque except the
last three.

### Surfaces and structure

| CSS variable | Value | Power Fx name | RGBA() | Used for |
| --- | --- | --- | --- | --- |
| `--clr-surface` | `#ffffff` | `clrSurface` | `RGBA(255, 255, 255, 1)` | Panel and card fill |
| `--clr-text-inverse` | `#ffffff` | `clrTextInverse` | `RGBA(255, 255, 255, 1)` | Text on navy fills |
| `--clr-canvas` | `#f5f7fa` | `clrCanvas` | `RGBA(245, 247, 250, 1)` | Page background, sticky table headers |
| `--clr-navy-50` | `#f3f7fb` | `clrNavy50` | `RGBA(243, 247, 251, 1)` | Softest navy tint |
| `--clr-surface-alt` | `#edf1f5` | `clrSurfaceAlt` | `RGBA(237, 241, 245, 1)` | Inset/secondary surface |
| `--clr-border-subtle` | `#e6ebf0` | `clrBorderSubtle` | `RGBA(230, 235, 240, 1)` | Hairline dividers |
| `--clr-border` | `#d7dee8` | `clrBorder` | `RGBA(215, 222, 232, 1)` | Default 1px border |
| `--clr-border-strong` | `#bdc9d5` | `clrBorderStrong` | `RGBA(189, 201, 213, 1)` | Emphasised border |
| `--clr-navy-300` | `#9fb4c9` | `clrNavy300` | `RGBA(159, 180, 201, 1)` | Muted text on navy |
| `--clr-navy-700` | `#1b4b7a` | `clrNavy700` | `RGBA(27, 75, 122, 1)` | Links, tab underline, chart series 1 |
| `--clr-navy-800` | `#12365e` | `clrNavy800` | `RGBA(18, 54, 94, 1)` | Primary button fill |
| `--clr-navy-900` | `#0b2341` | `clrNavy900` | `RGBA(11, 35, 65, 1)` | Sidebar fill |
| `--clr-navy-950` | `#081a2f` | `clrNavy950` | `RGBA(8, 26, 47, 1)` | Topbar fill, `theme-color` |
| `--clr-selected` | `#ddebfa` | `clrSelected` | `RGBA(221, 235, 250, 1)` | Selected row / active card tint |
| `--clr-accent` | `#2672b9` | `clrAccent` | `RGBA(38, 114, 185, 1)` | Accent |
| `--clr-accent-strong` | `#245d9d` | `clrAccentStrong` | `RGBA(36, 93, 157, 1)` | Accent pressed, GearBox variant |
| `--clr-focus` | `#6fa7db` | `clrFocus` | `RGBA(111, 167, 219, 1)` | Focus ring |

`--clr-navy-950` is duplicated as `<meta name="theme-color" content="#081a2f">` in
`index.html:6`. There is no `navy-100/200/400/500/600` — the navy ramp is deliberately
sparse (50, 300, 700, 800, 900, 950). Do not interpolate missing steps in the Canvas build.

### Text

| CSS variable | Value | Power Fx name | RGBA() | Used for |
| --- | --- | --- | --- | --- |
| `--clr-text-primary` | `#142033` | `clrTextPrimary` | `RGBA(20, 32, 51, 1)` | Body and headings |
| `--clr-text-secondary` | `#35465a` | `clrTextSecondary` | `RGBA(53, 70, 90, 1)` | Secondary copy |
| `--clr-text-tertiary` | `#526477` | `clrTextTertiary` | `RGBA(82, 100, 119, 1)` | Table meta |
| `--clr-text-muted` | `#657287` | `clrTextMuted` | `RGBA(101, 114, 135, 1)` | Hints, `<small>` |
| `--clr-text-faint` | `#8491a0` | `clrTextFaint` | `RGBA(132, 145, 160, 1)` | Placeholders, empty states |

Five levels of grey text is more than Canvas layouts usually need. If the builder must
collapse, keep `clrTextPrimary`, `clrTextMuted` and `clrTextFaint` and map the other two
onto `clrTextPrimary` — never onto `clrTextFaint`, which fails contrast on white.

### Status ramps

| CSS variable | Value | Power Fx name | RGBA() |
| --- | --- | --- | --- |
| `--clr-success` | `#0b8f87` | `clrSuccess` | `RGBA(11, 143, 135, 1)` |
| `--clr-success-text` | `#08766f` | `clrSuccessText` | `RGBA(8, 118, 111, 1)` |
| `--clr-success-border` | `#a9d8d0` | `clrSuccessBorder` | `RGBA(169, 216, 208, 1)` |
| `--clr-success-bg` | `#e3f6f2` | `clrSuccessBg` | `RGBA(227, 246, 242, 1)` |
| `--clr-warning` | `#b7791f` | `clrWarning` | `RGBA(183, 121, 31, 1)` |
| `--clr-warning-text` | `#8c5d13` | `clrWarningText` | `RGBA(140, 93, 19, 1)` |
| `--clr-warning-border` | `#efd5a6` | `clrWarningBorder` | `RGBA(239, 213, 166, 1)` |
| `--clr-warning-bg` | `#fff0d5` | `clrWarningBg` | `RGBA(255, 240, 213, 1)` |
| `--clr-danger` | `#c43d3d` | `clrDanger` | `RGBA(196, 61, 61, 1)` |
| `--clr-danger-text` | `#a62d2d` | `clrDangerText` | `RGBA(166, 45, 45, 1)` |
| `--clr-danger-border` | `#e8b7b7` | `clrDangerBorder` | `RGBA(232, 183, 183, 1)` |
| `--clr-danger-bg` | `#fde8e8` | `clrDangerBg` | `RGBA(253, 232, 232, 1)` |

### Transparent

| CSS variable | Value | Power Fx name | RGBA() | Notes |
| --- | --- | --- | --- | --- |
| `--clr-overlay` | `#06152599` | `clrOverlay` | `RGBA(6, 21, 37, 0.6)` | Alpha byte `0x99` = 153 → `153/255 ≈ 0.6` |
| `--clr-shadow` | `#00000055` | `clrShadow` | `RGBA(0, 0, 0, 0.333)` | Alpha byte `0x55` = 85 → `85/255 ≈ 0.333` |
| `--clr-row-hover` | `var(--clr-canvas)` | `clrRowHover` | `RGBA(5, 55, 130, 0.04)` | Table row hover (`src/styles.css:9`, `:1342`). **Translucent in Canvas on purpose** — see below |

`clrOverlay` is the modal scrim. In Canvas it is a full-screen `GroupContainer` `Fill`
behind the dialog container — Canvas has no `backdrop` pseudo-element.

`clrRowHover` is opaque on the web (`tbody tr:hover` paints the row itself, under the
text) but **translucent in Canvas**. A modern `GroupContainer` has no `HoverFill`, so the
Canvas hover is a transparent `Rectangle` laid *over* the whole row
([02-component-patterns.md](02-component-patterns.md) §8) — an opaque `clrCanvas` there
would blank the text. `RGBA(5, 55, 130, 0.04)` composited on `clrSurface` #ffffff is
exactly `clrCanvas` #f5f7fa, so the visible colour is the web colour. Do not "correct" it
to the opaque value.

## 2. The 4-part ramp — the most reusable rule here

Every status family is a **four-part ramp** and is always consumed as a set:

| Part | Role | Example: danger |
| --- | --- | --- |
| `-bg` | Container fill | `RGBA(253, 232, 232, 1)` |
| `-border` | 1px container border | `RGBA(232, 183, 183, 1)` |
| `-text` | Text and icon on that fill | `RGBA(166, 45, 45, 1)` |
| base | Solid accent — bar, dot, left rule, filled button | `RGBA(196, 61, 61, 1)` |

Neutral has no `-text`/`-bg` pair of its own; it uses `clrSurfaceAlt` as fill,
`clrBorder` as border and `clrTextSecondary` as text.

**Rule for the Canvas build:** never pick a status colour on its own. Choosing a `Fill`
commits you to the matching `Color` and `BorderColor` from the same ramp. This is what the
Canvas QA check `QACHK-LOW-CONTRAST-TEXT` is actually testing, and the ramp is designed so
that `-text` on `-bg` passes.

## 3. Spacing — `--spc-*`

Scale: **4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48**.

| CSS variable | px | Power Fx name |
| --- | --- | --- |
| `--spc-4` | 4 | `spc4` |
| `--spc-8` | 8 | `spc8` |
| `--spc-12` | 12 | `spc12` |
| `--spc-16` | 16 | `spc16` |
| `--spc-20` | 20 | `spc20` |
| `--spc-24` | 24 | `spc24` |
| `--spc-32` | 32 | `spc32` |
| `--spc-40` | 40 | `spc40` |
| `--spc-48` | 48 | `spc48` |

The scale is strictly enforced — raw pixel padding and gaps are rare outside chart
internals. Keep it that way in Canvas: `Padding*` and `Gap` take a `spc*` value, never a
literal.

## 4. Radius — `--rad-*`

| CSS variable | px | Power Fx name | Canvas |
| --- | --- | --- | --- |
| `--rad-sm` | 4 | `radSm` | Four corner properties, or `ModernCard.BorderRadius` |
| `--rad-md` | 8 | `radMd` | Default for `.panel` |
| `--rad-lg` | 12 | `radLg` | Product-type cards only |
| `--rad-pill` | 999 | `radPill` | **See below** |

Rounding is spelled differently per Canvas control. `GroupContainer` and the modern
text/input/button controls take the four corner properties `RadiusTopLeft`,
`RadiusTopRight`, `RadiusBottomLeft`, `RadiusBottomRight`. `ModernCard` takes a single
numeric `BorderRadius`. `Rectangle` has no rounding at all — use a `GroupContainer` for a
rounded filled surface. Confirm with `describe_control` before styling.

**`radPill` does not port as a value.** A 999px radius on a variable-width chip is a CSS
idiom; Canvas needs a real number. Set the radius to **half the control's fixed height**
instead — status chips render at 20px tall, so `RadiusTopLeft: =10` and the other three
corners. Do not pass 999 to `BorderRadius`; it clamps unpredictably across control types.

*2026-08-30:* the live app defines `radPill = 999` and the `ModernText` status pill
(22 tall, [02-component-patterns.md](02-component-patterns.md) §5) sets the four
`Radius*` corner properties to it — on the modern text control the corner radius clamps
to half the height and renders a clean pill. That is the one sanctioned use of the 999
value; `ModernCard.BorderRadius` still takes the half-height number. `Badge` is no longer
used for status.

## 5. Type scale — `--fnt-*`

| CSS variable | px | Power Fx name | Role |
| --- | --- | --- | --- |
| `--fnt-micro` | 9 | `fntMicro` | Dense chart labels |
| `--fnt-caption` | 10 | `fntCaption` | Status chips, table headers |
| `--fnt-label` | 11 | `fntLabel` | Field labels, eyebrows |
| `--fnt-body` | 12 | `fntBody` | Default body |
| `--fnt-body-lg` | 15 | `fntBodyLg` | Emphasised body, card titles |
| `--fnt-h3` | 18 | `fntH3` | Panel headings |
| `--fnt-h2` | 24 | `fntH2` | Section headings |
| `--fnt-h1` | 32 | `fntH1` | Page title |

This scale is **deliberately dense** — it was designed for a shop-floor tablet showing a
16-point checklist without scrolling. Do not inflate it toward the Canvas design guide's
suggested "body at 14–16": that would break the checklist density the whole app is built
around. The hierarchy comes from the 9→32 spread, which is already dramatic.

9px and 10px text is below the readable minimum for anything a user must act on. Restrict
`fntMicro` and `fntCaption` to chart axis labels and status chips, exactly as the mockup
does, and never use them for an interactive label.

## 6. Structural sizes — `--sz-*`

The comment on this group reads **`GIỮ NGUYÊN GIÁ TRỊ`** — keep the values as they are.
These are fixed pixel measurements, not a scale to be re-derived.

| CSS variable | px | Power Fx name | Used for |
| --- | --- | --- | --- |
| `--sz-sidebar` | 232 | `szSidebar` | Sidebar width |
| `--sz-sidebar-rail` | 78 | `szSidebarRail` | **Declared but unused — deliberately** |
| `--sz-topbar` | 68 | `szTopbar` | Topbar height |
| `--sz-topbar-compact` | 60 | `szTopbarCompact` | Topbar height below 640 (`src/styles.css:4147`) |
| `--sz-input` | 46 | `szInput` | Input and select height |
| `--sz-touch` | 44 | `szTouch` | Minimum tap target |
| — (Canvas only) | 200 | `szFilterCell` | `LayoutMinWidth` of **every** cell in a filter bar; the pitch `FilterBarH()` counts rows with |
| — (Canvas only) | 20 | `szScrollbar` | Vertical scrollbar gutter of the root content scroller, subtracted when computing an inner width |

`szFilterCell` and `szScrollbar` (added 2026-08-30) have no CSS counterpart: the web
filter bar is a CSS grid that wraps by itself and the browser owns the scrollbar. In
Canvas both have to be numbers, and they belong here so no screen invents its own.
`szFilterCell` is a minimum, not a width — cells still grow with `FillPortions`.

**`--sz-topbar-compact` is live.** Below 640 the topbar drops to 60 and the drawer and
scrim follow it — `src/styles.css:4147`, `:4161`, `:4168`. Implement it.

**`--sz-sidebar-rail` is the only dead token, and it was rejected on purpose.** A collapsed
78px icon-only rail was designed, then replaced by a full-label drawer that is *wider* than
the desktop sidebar. `src/styles.css:4020-4021` records why:

> *"Thiet bi chinh la tablet. O kho doc, menu thanh ngan keo day du nhan — day icon khong
> chu khong dung duoc khi dung mot tay tren chuyen."*
> (The primary device is a tablet. In portrait the menu becomes a full-label drawer — an
> icon-only rail cannot be used one-handed on the line.)

Do not build a rail in Canvas on the strength of this token. See
[04-responsive-rules.md](04-responsive-rules.md) §7.

`--sz-touch: 44px` is the accessibility floor and is applied to `.btn` and `.icon-btn`.
Carry it into Canvas as a hard minimum on every interactive control; the Canvas design
guide asks for 44px and prefers 48px, and this app already committed to 44.

## 7. Variant theming — 18 scoped tokens that do not port

Eighteen further custom properties are declared **outside** `:root`, scoped to a variant
class. They all alias back to base tokens, which makes them a CSS convenience rather than
new design decisions. Canvas has no scoped custom properties, so each set becomes a
conditional formula.

### Product type — `.product-type-grid > button` (`src/styles.css:4870-4882`)

Three tokens × three product types:

| Variant | `--type-color` | `--type-soft` | `--type-border` |
| --- | --- | --- | --- |
| `.type-gearbox` | `clrAccentStrong` | `clrSelected` | `clrBorderStrong` |
| `.type-motor` | `clrSuccessText` | `clrSuccessBg` | `clrSuccessBorder` |
| `.type-gearmotor` | `clrWarning` | `clrWarningBg` | `clrWarningBorder` |

```powerfx
// Canvas replacement — one formula per role, switched on the product type
TypeColor(pt: Text): Color =
    Switch(pt,
        "GearBox",   RGBA(36, 93, 157, 1),
        "Motor",     RGBA(8, 118, 111, 1),
        "GearMotor", RGBA(183, 121, 31, 1),
        RGBA(27, 75, 122, 1));

TypeSoft(pt: Text): Color =
    Switch(pt,
        "GearBox",   RGBA(221, 235, 250, 1),
        "Motor",     RGBA(227, 246, 242, 1),
        "GearMotor", RGBA(255, 240, 213, 1),
        RGBA(243, 247, 251, 1));

TypeBorder(pt: Text): Color =
    Switch(pt,
        "GearBox",   RGBA(189, 201, 213, 1),
        "Motor",     RGBA(169, 216, 208, 1),
        "GearMotor", RGBA(239, 213, 166, 1),
        RGBA(215, 222, 232, 1));
```

### Template selector — `.template-selector > button` (`src/styles.css:3608-3631`)

Two tokens, same three product types, with a navy default on the base selector:
`--template-color` defaults to `clrNavy700` and `--template-soft` to `clrNavy50`, then the
same three `.type-*` classes override them to the same colours as the table above (minus
the border). Reuse `TypeColor()` / `TypeSoft()` and supply the navy pair as the fallback
branch — do not author a second set of formulas.

**Defect found while extracting.** `.template-selector > button.active` sets
`outline: 3px solid color-mix(in srgb, var(--type-color) 30%, transparent)`, but
`--type-color` is never defined in the `.template-selector` scope — only
`--template-color` is. The active outline therefore resolves against an undefined
variable. Two consequences: the mockup's active state on the template selector is not
rendering as designed, and the Canvas build should not try to reproduce it. Use
`--template-color` at 30% alpha, i.e. `RGBA(r, g, b, 0.3)` from the matching ramp.
`color-mix()` has no Power Fx equivalent — express the blend as a literal alpha instead.

### Score ring — `.score-ring` (`src/styles.css:2168`)

`--score: 0deg` is an angle driving a `conic-gradient` donut. **It does not port at all.**
Canvas cannot draw an arc; `src/styles.css:2075-2077` already records the house
substitute — a row of rectangles split by `FillPortions`, which the comment calls
"tương đương một-đổi-một" (equivalent one-for-one). Replace the ring with the same
stacked-bar treatment; see `02-component-patterns.md` §Charts.

## 8. Typography beyond size

### Font family

`src/styles.css:2` declares `font-family: Inter, "Segoe UI", Arial, sans-serif` with
`font-synthesis: none`.

**Inter is never loaded.** There is no `@font-face` rule anywhere in the stylesheet and no
font link or preconnect in `index.html`. In practice the app renders in **Segoe UI** on
Windows, which is the platform it runs on. The Inter declaration is aspirational.

For Canvas: use `Font.'Segoe UI'`, which is what users actually see today and is a
first-class Canvas font. Do not chase Inter — Canvas custom fonts require uploading the
face as a media resource and buy nothing the mockup was actually shipping.

### Weight

Weights in use: `700` (16×), `750` (14×), `800` (31×), `850` (5×), `900` (1×). The
non-standard `750` and `850` are a deliberate convention, not typos — they work because
Segoe UI has a variable axis in modern browsers.

Canvas `FontWeight` is a four-value enum, so the axis collapses:

| CSS weight | Canvas `FontWeight` |
| --- | --- |
| 700, 750 | `FontWeight.Semibold` |
| 800, 850, 900 | `FontWeight.Bold` |
| 400 (unset) | `FontWeight.Normal` |

The collapse is lossy and that is acceptable: the mockup uses 750 and 850 for micro-tuning
within an already-bold band, not to create a distinct level of hierarchy.

### Line height and letter spacing

Line heights: `1.5` (7×), `1.55` (4×), `1.45`, `1.4` (3× each), `1.6` (2×), and `1.2` /
`1.1` / `1` on headings and numerals. **Canvas has no line-height property.** Vertical
rhythm has to come from control height and `Padding*` instead. Budget roughly
`fontSize × 1.5` of control height for body text and `× 1.2` for headings when sizing
`ModernText` controls, then verify nothing clips.

Letter spacing: `1–1.5px` on brand and kicker text, `0.4–0.8px` on uppercase table headers
and eyebrows. **Canvas has no letter-spacing property either.** Uppercase eyebrow text
loses its tracking; accept that rather than faking it with spaced characters, which breaks
screen readers and search.

## 9. Elevation — the one ungoverned area

Shadows were **never tokenized**. Only `--clr-overlay` and `--clr-shadow` exist; the rest
are eight ad-hoc literals spread across three different base colours (`8,26,47`,
`11,45,82`, `12,40,70`):

| Selector | `src/styles.css` | Value |
| --- | --- | --- |
| `.segmented button.active` | `:715` | `0 1px 4px rgba(8, 26, 47, 0.12)` |
| `.stat-card-action:hover` | `:1006` | `0 4px 14px rgba(11, 45, 82, 0.08)` |
| `.product-type-grid > button` | `:4848` | `0 8px 22px rgba(12, 40, 70, 0.06)` |
| `.quick-account-list` | `:392` | `0 10px 24px rgba(8, 26, 47, 0.12)` |
| `.notification-pop` | `:570` | `0 12px 35px rgba(8, 26, 47, 0.2)` |
| `.product-type-grid > button:hover` | `:4863` | `0 14px 30px rgba(12, 40, 70, 0.13)` |
| `.login-card` | `:301` | `0 14px 36px rgba(8, 26, 47, 0.12)` |
| `.modal` | `:2578` | `0 20px 60px var(--clr-shadow)` |

Proposed tokens, and the Canvas mapping. **Canvas has exactly three elevation values** —
`DropShadow.Semilight`, `DropShadow.Regular`, `DropShadow.Heavy`, available on
`GroupContainer` and `ModernCard` — so the eight collapse to three:

| Token | Covers | Canvas |
| --- | --- | --- |
| `--shd-sm` `0 1px 4px rgba(8,26,47,.12)` | `.segmented button.active`, `.stat-card-action:hover` | `DropShadow.Semilight` |
| `--shd-md` `0 10px 24px rgba(8,26,47,.12)` | `.quick-account-list`, `.login-card`, both `.product-type-grid` states | `DropShadow.Regular` |
| `--shd-lg` `0 20px 60px rgba(0,0,0,.33)` | `.notification-pop`, `.modal` | `DropShadow.Heavy` |

Offset, blur and colour are not separately controllable in Canvas. Pick the enum by
intent — resting card, raised surface, floating overlay — not by matching pixel values.

### Focus

Global focus treatment on `button, input, select, textarea, summary`
(`src/styles.css:112-114`):

```css
outline: 2px solid var(--clr-focus);
outline-offset: 2px;
```

Input focus adds a border change and a ring (`src/styles.css:351-352`):
`border-color: var(--clr-navy-700)` plus `box-shadow: 0 0 0 3px rgba(27, 75, 122, 0.1)`.

Canvas draws its own focus indicator and it is not restyleable. Do not attempt to
reproduce these; instead make sure `FocusedBorderColor` and `FocusedBorderThickness` are
set where the control exposes them, and rely on the platform for the rest.

## 10. Breakpoints and motion

Six desktop-first `max-width` breakpoints: **1180 / 900 / 760 / 640 / 560 / 500**.

These map onto the four Canvas size tiers via `App.SizeBreakpoints = [640, 900, 1180]`.
[04-responsive-rules.md](04-responsive-rules.md) §3 is the authoritative mapping and the
rest of that document is a hard requirement, not guidance.

Plus a print block at `src/styles.css:5305-5325` which hides `.topbar`, `.sidebar`,
`.head-actions` and `.btn`, sets `.panel { break-inside: avoid }`, and forces
`.report-grid` to two columns. This matters — the Reports screen ships an
`"In / Lưu PDF"` action, so print is a real output mode, not an afterthought.

Canvas has no print stylesheet. A print/export path has to be built explicitly; see
`../05-power-platform/04-power-automate-guide.md` §Export.

Motion is minimal by design:

- `transition: … 0.15s ease` on all form controls (`src/styles.css:94-98`)
- `160ms ease` on product-type cards
- `.btn:active { transform: translateY(1px) }`
- `.product-type-grid > button:hover { transform: translateY(-4px) }`
- **No `@keyframes` anywhere in 5,325 lines.**

Almost none of this survives the port, and that is fine. Canvas has no transition
property; hover transforms are unavailable on touch anyway, and the app already commits to
never requiring hover (root `README.md:60-67`). Drop the motion layer entirely rather than
approximating it.

## 11. `App.Formulas` block — ready to paste

```powerfx
// ---- Colour: semantic roles (from src/styles.css --clr-*) ----
clrSurface        = RGBA(255, 255, 255, 1);
clrTextInverse    = RGBA(255, 255, 255, 1);
clrCanvas         = RGBA(245, 247, 250, 1);
clrNavy50         = RGBA(243, 247, 251, 1);
clrSurfaceAlt     = RGBA(237, 241, 245, 1);
clrBorderSubtle   = RGBA(230, 235, 240, 1);
clrBorder         = RGBA(215, 222, 232, 1);
clrBorderStrong   = RGBA(189, 201, 213, 1);
clrNavy300        = RGBA(159, 180, 201, 1);
clrNavy700        = RGBA(27, 75, 122, 1);
clrNavy800        = RGBA(18, 54, 94, 1);
clrNavy900        = RGBA(11, 35, 65, 1);
clrNavy950        = RGBA(8, 26, 47, 1);
clrSelected       = RGBA(221, 235, 250, 1);
clrAccent         = RGBA(38, 114, 185, 1);
clrAccentStrong   = RGBA(36, 93, 157, 1);
clrFocus          = RGBA(111, 167, 219, 1);
clrTextPrimary    = RGBA(20, 32, 51, 1);
clrTextSecondary  = RGBA(53, 70, 90, 1);
clrTextTertiary   = RGBA(82, 100, 119, 1);
clrTextMuted      = RGBA(101, 114, 135, 1);
clrTextFaint      = RGBA(132, 145, 160, 1);
clrSuccess        = RGBA(11, 143, 135, 1);
clrSuccessText    = RGBA(8, 118, 111, 1);
clrSuccessBorder  = RGBA(169, 216, 208, 1);
clrSuccessBg      = RGBA(227, 246, 242, 1);
clrWarning        = RGBA(183, 121, 31, 1);
clrWarningText    = RGBA(140, 93, 19, 1);
clrWarningBorder  = RGBA(239, 213, 166, 1);
clrWarningBg      = RGBA(255, 240, 213, 1);
clrDanger         = RGBA(196, 61, 61, 1);
clrDangerText     = RGBA(166, 45, 45, 1);
clrDangerBorder   = RGBA(232, 183, 183, 1);
clrDangerBg       = RGBA(253, 232, 232, 1);
clrOverlay        = RGBA(6, 21, 37, 0.6);
clrShadow         = RGBA(0, 0, 0, 0.333);
clrRowHover       = RGBA(5, 55, 130, 0.04);   // translucent: overlay above the text; = clrCanvas on clrSurface

// ---- Spacing 4/8/12/16/20/24/32/40/48 ----
spc4  = 4;   spc8  = 8;   spc12 = 12;
spc16 = 16;  spc20 = 20;  spc24 = 24;
spc32 = 32;  spc40 = 40;  spc48 = 48;

// ---- Radius ----
radSm = 4;  radMd = 8;  radLg = 12;
// radPill: no value — use half the control's fixed height (chips are 20 tall → 10)

// ---- Font size ----
fntMicro   = 9;   fntCaption = 10;  fntLabel = 11;
fntBody    = 12;  fntBodyLg  = 15;
fntH3      = 18;  fntH2      = 24;  fntH1    = 32;

// ---- Structural sizes — fixed, do not re-derive ----
szSidebar = 232;  szTopbar = 68;  szInput = 46;  szTouch = 44;
// szSidebarRail (78) and szTopbarCompact (60) are declared but unused — omitted.
// Canvas-only sizes (no CSS counterpart) — 2026-08-30
szFilterCell = 200;   // LayoutMinWidth of every filter-bar cell — see FilterBarH() in 02-component-patterns.md §7
szScrollbar  = 20;    // root content scroller gutter, subtracted from inner widths

// ---- Variant theming (replaces scoped CSS custom properties) ----
TypeColor(pt: Text): Color =
    Switch(pt, "GearBox", clrAccentStrong, "Motor", clrSuccessText,
               "GearMotor", clrWarning, clrNavy700);
TypeSoft(pt: Text): Color =
    Switch(pt, "GearBox", clrSelected, "Motor", clrSuccessBg,
               "GearMotor", clrWarningBg, clrNavy50);
TypeBorder(pt: Text): Color =
    Switch(pt, "GearBox", clrBorderStrong, "Motor", clrSuccessBorder,
               "GearMotor", clrWarningBorder, clrBorder);
```

Named formulas are recomputed automatically and cost nothing at runtime, which is why
these belong in `App.Formulas` rather than in `App.OnStart` as `Set()` variables. See
`../05-power-platform/03-coding-conventions.md` §2.

The derived formulas that consume these tokens — `ToneFill()` / `ToneText()` /
`ToneBorder()`, `StatusTone()`, the workflow-chip helpers and `PillW()`
([02-component-patterns.md](02-component-patterns.md) §5), and `FilterBarH()` (§7 of the
same document) — sit in the same `App.Formulas` block directly below this one.
