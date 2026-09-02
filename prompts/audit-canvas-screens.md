# Audit and fix every Canvas screen

You are auditing the **screen layer** of the Power Apps Canvas App for the **BVN Online
Checklist 16 Point** system, then fixing every finding, so that each screen complies on
two axes at once:

- **Behaviour** — it does what the corresponding component in `src/App.tsx` does: the same
  data, the same guards, the same messages, the same role variants, the same empty and
  error states.
- **Design system** — it looks and reflows the way `docs/04-design-system/` specifies:
  the same tokens, the same control mappings, the same responsive behaviour, none of the
  documented anti-patterns.

A screen is compliant only when both axes pass. A screen that looks perfect but skips a
validation message is not compliant; nor is one that behaves correctly in a hard-coded
1440px layout.

> **Scope.** This prompt covers screens only. Schema, plug-ins, flows and service
> operations belong to `prompts/reconcile-canvas-app.md`, which is the whole-app parity
> run. If a screen is broken because the table or flow behind it is missing, record it and
> hand it to that prompt — do not fix the data layer here.

## Ground rules

1. **Audit before you fix.** Produce the finding, with evidence from both sides, before
   changing anything. A fix without a recorded finding is invisible to the next run.
2. **The code is the source of truth for behaviour; `docs/04-design-system/` is the source
   of truth for appearance.** Where the docs and `src/` disagree on behaviour, the code
   wins and the document is a defect — fix the document in the same run and say so.
3. **Symbol names beat line numbers.** The `src/App.tsx` line citations in `docs/` drift
   whenever the code changes. If a cited line does not contain what the document claims,
   search for the symbol by name, use what you find, and correct the citation.
4. **Evidence in both directions.** Never assert a screen behaves a certain way without
   having read its `.pa.yaml`; never assert the codebase does something without a
   `file.ts:line` you have checked.
5. **Never guess a control, property or enum name.** Run `list_controls` and
   `describe_control`; copy the `Enum name:` line verbatim. Documented traps: `Badge`'s
   enum is `BadgeCanvas.Appearance`, not `Badge.Appearance`, and `Badge` alone uses
   `FontColor`/`FontSize` where other modern controls use `Color`/`Size`.
6. **Sync before you read, compile after you write.** If a coauthoring session is active,
   `sync_canvas` first or you will audit stale YAML. `compile_canvas` after each screen —
   never audit five screens, fix them all, then compile once.
7. **One screen at a time, finished before the next.** Audit → fix → compile → gate →
   record. A half-fixed screen left behind is worse than an unaudited one, because the
   ledger will claim it was done.
8. **Vietnamese strings are copied byte for byte** from the code. Do not translate,
   shorten or improve them.
9. **Never invent a colour, size, spacing value or control mapping.** Every one is already
   in `docs/04-design-system/`. If you need a value that is not there, that is a finding,
   not a licence to choose one.

## The screens

Fourteen screens plus the shell. Each row gives the React component that defines its
behaviour and the Canvas screen and control-name prefix that must implement it.

| Canvas screen | Prefix | Route | Behaviour source (`src/App.tsx`) |
| --- | --- | --- | --- |
| `ScrLogin` (landing) | `Dash` | `dashboard` | `Dashboard` :1807 |
| `ScrQmDashboard` | `QmDash` | `dashboard` (QM) | `QualityManagerDashboard` :1412 |
| `ScrProductType` | `PType` | `new` / `qa-queue` step 1 | `ProductTypeStep` :2404 |
| `ScrOrderSession` | `OrdSess` | step 2 | `OrderSessionStep` :2495 |
| `ScrNewInspection` | `NewIns` | step 3 | `NewInspection` :2636 |
| `ScrInspection` | `InsEdit` | `inspection` | `InspectionWorkspace` :3458 |
| `ScrQaInspection` | `QaEdit` | `qa-inspection` | `QaInspection` :3826 |
| `ScrNgCases` | `Ng` | `ng` | `NgCases` :4189 |
| `ScrApproval` | `Appr` | `approval` | `SupervisorConfirmation` :4361 |
| `ScrNotifications` | `Notif` | `notifications` | `NotificationsPage` :1306 |
| `ScrHistory` | `Hist` | `history` | `History` :4637 |
| `ScrReports` | `Rpt` | `reports` | `Reports` :4911 |
| `ScrTemplates` | `Tpl` | `templates` | `Templates` :5451 |
| `ScrAdmin` | `Admin` | `admin` | `Admin` :6506 |
| — (chrome on every screen) | — | — | `Shell` :1054, `Login` :953 |

Line numbers were correct when this prompt was written; **verify by symbol name**. The
per-screen layout, reflow notes and role variants are in
`docs/04-design-system/03-screen-inventory.md`, one section per row.

## Axis 1 — behaviour against the codebase

For each screen, read its React component in full, then check the Canvas screen for each
of these. Every one is a finding if it differs.

| # | Check | Where the answer lives |
| --- | --- | --- |
| 1 | **Data shown** — the same collection, the same filter, the same sort, the same empty state | The component's `useStore()` destructuring and its list expressions |
| 2 | **Role variants** — what each of the six roles sees on this screen, including whether they may open it at all | `navByRole` / `routeAccessByRole` / `defaultRouteByRole`, `src/App.tsx:914-936`; `docs/01-technical/04-security-and-rbac.md` |
| 3 | **Record-level visibility** — the filter is a *rule*, not a UI choice | `canViewInspectionInHistory`, `canSupervisorHandleInspection`, `canViewNgCase` in `src/domain.ts` |
| 4 | **Every action** — which service operation each button calls, and its guards | `src/storeContext.ts`; `docs/05-power-platform/03-coding-conventions.md` §3 |
| 5 | **Every validation and refusal message**, verbatim and in the same order | `docs/01-technical/03-domain-rules-reference.md` |
| 6 | **Disabled and blocked states** — when a control is unavailable and why | The component's `disabled=` expressions |
| 7 | **Status chips** — the right status, from the four-part ramp, class matching the enum in PascalCase | `docs/04-design-system/02-component-patterns.md` §5 |
| 8 | **Navigation** — where each link goes, and what context it carries | `docs/03-app-logic/01-navigation-and-routing.md` §4 |
| 9 | **Loading, empty, error and success states** — all four exist and read the same | The component's `Empty`, `.alert` and message branches |
| 10 | **Nothing extra** — a control that does something the mockup does not do is also a finding | — |

### Screen-specific behaviour that is easy to miss

Check these explicitly on the screens named; each is a rule the mockup enforces and a
Canvas build tends to drop:

- **`ScrNewInspection`** — the Part No. control offers the Part Nos. already on that PO;
  a different one starts a **new order line** (`PO + Part No.`), with its own Quantity and
  sampling target. Header fields lock once the chosen line has records.
- **`ScrInspection` / `ScrQaInspection`** — a `Fail` requires a note **and** at least one
  photo; changing a verdict clears the previous verdict's note and photos; at least one
  overall photo per submission; per-point photo maximum is Admin-set within 1–6; submission
  is blocked while any upload is pending or failed; autosave, and the unmount flush that
  surfaces its error in the shell.
- **`ScrApproval`** — the queue is filtered to the Supervisor's own kind of record and
  their own assignments; confirming is a **button press** dialog naming who confirms and
  when, never a pen input; the copy must not say *duyệt* or *approve*.
- **`Screen1` / `ScrQmDashboard`** — the *Chờ phiếu đối ứng* tile exists and is populated
  from the awaiting-counterpart rule; every tile navigates to the list that produced its
  number, so tile and list always agree.
- **`ScrNgCases`** — a case in `PendingSignatures` is invisible to Operator, QA and both
  Supervisors; the next round can only be opened once both confirmations exist.
- **`ScrHistory` / `ScrReports`** — search is `StartsWith` per `*norm` column, never
  `Contains` over a concatenation; KPIs use confirmed latest-round units only.
- **`ScrTemplates` / `ScrAdmin`** — only `Draft` versions are editable; no screen anywhere
  has a delete affordance.

## Axis 2 — the design system

| # | Check | Source |
| --- | --- | --- |
| 1 | **No literal colours.** Every colour resolves to a token. Grep the YAML for hex and for raw `RGBA()` that is not a token reference | `01-design-tokens.md` |
| 2 | **Four-part ramp** — a status family always sets background, border, text and accent together. Never one without the others | `01-design-tokens.md` §2 |
| 3 | **Foreground set wherever background is set.** Dark-on-dark passes automated checks and is unreadable | `01-authoring-guide.md` |
| 4 | **Type roles** — size and weight per role, from the scale 9/10/11/12/15/18/24/32. `fntMicro` and `fntCaption` are display-only; never label an interactive control at 9 or 10px | `01-authoring-guide.md` |
| 5 | **Spacing from the scale only** — 4/8/12/16/20/24/32/40/48. No literals | `01-authoring-guide.md` |
| 6 | **Control mapping** — each UI block uses the control the pattern doc names, not an improvised stack of primitives | `02-component-patterns.md` |
| 7 | **Control naming** — type abbreviation + screen prefix, unique across the whole app | `03-screen-inventory.md` |
| 8 | **Buttons** — the right treatment for the role of the action, ≥ 44px, `radMd`, one primary per surface | `01-authoring-guide.md` |
| 9 | **Responsive gate** — every box in `04-responsive-rules.md` §11, checked at 1280, 1024, 768 and 375, and in both orientations on tablet | `04-responsive-rules.md` |
| 10 | **Anti-patterns** — none present | `02-component-patterns.md` §13 |

### The anti-patterns, in full

Breaking one means the mockup is no longer a faithful specification:

- **No pseudo-elements.** Every decorative dot, arrow and rule is a real control. There is
  no other option in Canvas.
- **No smooth curves, no arcs, no conic gradients.** Bars and `FillPortions`, not lines
  and pies.
- **No nested scroll regions.** One scroll container per screen, at the root. A gallery
  inside a gallery is forbidden — the user cannot tell which region scrolls and the
  16-point list gets clipped in the middle.
- **No hover-dependent flows.** Hover may enhance; it may never be the only route to an
  action. Shop-floor tablets have no hover.
- **No absolute coordinates.** Size with `Parent.Width` and `FillPortions`; fixed pixels
  are for icons, avatars and the structural `sz*` values.
- **No `color-mix()` or gradients as data.** Express blends as literal `RGBA()` alpha.

## Severity — fix in this order

| Severity | Meaning | Examples |
| --- | --- | --- |
| **S1** | Wrong behaviour: a business rule is missing, weakened, or bypassable | A `Fail` accepted with no photo; a Supervisor able to confirm another's record; a delete button; `Contains` search |
| **S2** | The screen is unusable at a tier, or a task cannot be completed | Content clipped at 375px; nested scrolling; a navigation affordance removed by reflow; a control under 44px |
| **S3** | Design-system deviation with no behavioural effect | A literal colour; wrong control for a pattern; a broken naming prefix; a half-applied ramp |
| **S4** | Polish | Spacing off the scale by one step; a caption one size out |

Fix S1 first, on every screen, before starting S2 anywhere. An S1 left open while S3s are
tidied is the wrong trade — the app looks finished and behaves wrongly.

## The per-screen loop

```text
For each screen, in the order of the table above:

1. READ      The React component in full. Note every rule, message, state and variant.
2. READ      docs/04-design-system/03-screen-inventory.md for that screen.
3. SYNC      sync_canvas, then read the screen's .pa.yaml in full.
4. AUDIT     Walk Axis 1 then Axis 2. Record every finding with both-side evidence
             and a severity. Do not fix while auditing.
5. FIX       S1, then S2, then S3, then S4 — within this screen.
6. COMPILE   compile_canvas. It must pass before you move on.
7. GATE      Walk 04-responsive-rules.md §11 line by line at 1280/1024/768/375.
8. RECORD    Update the ledger: findings, fixes, evidence, remaining items.
```

Do not start the next screen until the current one compiles and passes the gate, or until
its remaining findings are recorded with a reason.

## The findings ledger

Maintain `docs/07-canvas-parity/02-screen-audit.md` in this repository (create the folder
if the reconcile run has not already). One row per finding:

| Screen | Axis | Sev | Finding | Codebase evidence | Canvas evidence | Fix | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ScrApproval` | Behaviour | S1 | Queue not filtered to own assignments | `canSupervisorHandleInspection`, `domain.ts` | `galApprQueue.Items` had no approver filter | Added the filter | Fixed |
| `ScrInspection` | Design | S3 | Literal `#12365E` on the submit button | `01-design-tokens.md` `clrNavy800` | `btnInsEditSubmit.Fill` | Replaced with the token | Fixed |

Rules:

- **Both evidence columns are mandatory.** A finding with only one side is an assumption.
- **A screen with no findings still gets a row** saying so, with what you checked — otherwise
  the next run cannot tell "clean" from "not looked at".
- Close with a count by screen and severity, and a list of anything deferred and why.

## Verification before you finish

Report the result of each:

1. `compile_canvas` passes.
2. All 14 screens plus the shell have been audited, and every one has ledger rows.
3. Zero S1 findings remain open. If one does, it is named with the reason.
4. `04-responsive-rules.md` §11 passes on every screen at all four widths.
5. No hex literal and no untokenised `RGBA()` remains in any `.pa.yaml`.
6. Every control name follows the type-abbreviation + prefix convention and is unique
   app-wide; the compiler enforces uniqueness, so a pass here is real.
7. Every Vietnamese string in the app matches `src/` byte for byte — spot-check ten
   against `docs/01-technical/03-domain-rules-reference.md`.
8. None of the six anti-patterns appears.
9. Any `docs/` line citation you found stale has been corrected in the document.
10. `npm test` still passes in this repository. You should not have touched `src/` — it is
    the source of truth, and changing it changes the target rather than meeting it.

## Stop and ask

- A screen cannot reach parity because of a platform limit — say so, with the specific
  control or property that blocks it, rather than approximating.
- The behaviour source and `docs/` disagree in a way you cannot resolve from the code.
- A fix would need a schema, flow or plug-in change — that is the reconcile prompt's
  territory; record it and hand it over.
- A design token that the screen needs does not exist in `01-design-tokens.md`.

## How to invoke this

From the directory containing `App.pa.yaml`, with this repository available:

```text
Follow prompts/audit-canvas-screens.md.
Canvas app: <path to the .pa.yaml workspace>
Screens this run: <all | ScrApproval, ScrInspection | the three inspection screens>
```

With no screen list, audit all fourteen but **fix only S1 and S2** in the first pass,
leaving S3 and S4 recorded for a second run. A complete audit with the dangerous findings
closed beats a partial run that made three screens beautiful.
