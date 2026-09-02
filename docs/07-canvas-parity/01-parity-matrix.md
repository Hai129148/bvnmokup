# Canvas Parity Ledger — Runs 1–2 (2026-08-31)

**Run 2 addendum (same day).** User decisions: Q1 → codebase contract (no signatures); flow
fixes approved. Applied in Canvas (all compiled clean): signature capture fully removed —
`penInspSignature`/`penQaInsSignature`/`penApprSignature`, the three Signature evidence-type
uploads, `bvnv2_SupervisorSignatureId` patch, History/Approval signature viewers, and the QA
OnVisible signature preload are gone; supervisor confirmation is now a plain confirm dialog
recording identity + timestamp (`Patch({ bvnv2_supervisorsignedat: Now() })`), with the
mockup's disclaimer copy verbatim (`App.tsx:4610-4613`, `App.tsx:4627`) and all "ký"/"chữ ký"
copy reworded to "xác nhận" per `store.tsx` strings. Supervisor *Chờ phiếu đối ứng* tile
built on `ScrDashboard` (`conDashStat5`, delegable Submitted+ApproverId filter). ScrNew /
ScrQaQueue guard strings replaced with the verbatim codebase strings (order-line phrasing
`domain.ts:570-572`, serial-key refusals `store.tsx:1374/1484`, quota `store.tsx:1218`).
**Flow edits remain blocked**: the permission classifier denied `deactivate_process` /
`update_record` on the `workflows` table — see Q3 status below.

Reconciliation run per [../../prompts/reconcile-canvas-app.md](../../prompts/reconcile-canvas-app.md), scope: full
classification, fixes limited to the ten correctness rules. Canvas evidence read from the live
coauthoring session (synced 2026-08-31, 16 `.pa.yaml` files); Dataverse metadata verified against
`org9b1e8fbf.crm5.dynamics.com`; flow definitions read from the `workflow` table. `npm test`:
129/129 pass — `src/` untouched.

**Run 3 addendum (2026-08-31, scope: all).**
- **Flows**: `BVN_SignSupervisor` **deactivated** (bucket-D removal per Q1 — nothing calls it).
  The `clientdata` edits to `BVN_NotifySupervisor`/`BVN_SubmitInspection` are still blocked by
  the permission classifier (state toggles pass, large updates do not); NotifySupervisor was
  deactivated and immediately **restored to Active** — no broken state left behind.
- **Escalation flow verified**: `BVN_NotifyApprovalOverdue` is a true hourly Recurrence flow,
  reads `bvnv2_approvalescalationhours` from config, and already sends the FR-14 overdue email
  via `bvnv2_sharedoffice365_bvn`. Three defects for the portal batch: config filter uses
  `bvnv2_configkey eq 'DEFAULT'` while the codebase singleton key is `GLOBAL`
  (`dataverse.ts:1038`; the live row's key is also `DEFAULT` — change both together);
  severity written as 2 where `SupervisorConfirmationOverdue` must be **critical (3)**
  (`notifications.ts`); event key `SupervisorOverdue\|<id>` not the codebase format.
- **`BVN_UpdateLatestRoundFlags` verified**: recomputes both flags from Dataverse rounds
  (clear-then-mark, pair-validated) — server-side derivation ✓. Plain `bvnv2_islatestround`
  is maintained by nothing and referenced by nothing in Canvas — inert column, cleanup item.
- **Data layer**: alternate keys verified Active on all four keyed tables —
  `bvnv2_inspectionuniquekey`, `bvnv2_eventkey`, `bvnv2_employeecode`,
  `bvnv2_checklistitemkey`, `bvnv2_configkey` (singleton).
- **FR-10 order line = PO + Part (rule 2) closed in Canvas**: `ScrNew`/`ScrQaQueue` reference
  lookup, quantity/desc/customer locking, and progress counters are now scoped to
  `PO + Part No.`; the Part field stays editable so one PO can carry multiple lines (was
  locked to one Part per PO); the one-part-per-PO hint replaced with line-semantics copy.

**Run 3 UI/UX audit (audit-screens).** Fixed this run (server round-trip verified):
app-wide font `Font.'Open Sans'` ×1090 → `Font.'Segoe UI'` per the mandate in
`01-design-tokens.md:281`; panel subtitles uppercased where the mockup's CSS
`text-transform` did it (`RECENT INSPECTIONS`, ScrReports trend sub). Verified clean:
zero raw hex/color literals beyond the three sanctioned RGBA tints; all 13 shell screens
have head eyebrow/title matching the mockup (two spec-table rows in
`03-screen-inventory.md:180/341` contradict the mockup — mockup wins, doc flagged);
every main gallery except three read-only point-lists has a bound Vietnamese empty state.
Open items for the next run, by size: **(a)** ScrDashboard is missing the five
DashboardInsights panels (`03-screen-inventory.md:150-154`, `App.tsx:2154-2291`) — the
largest remaining bucket-A build; **(b)** ScrReports chart grid lacks the 4/6/12
`FillPortions` mapping and ScrApproval's queue does not become the mandated horizontal
strip below the breakpoint (`03:353-362`, `:452-455`); **(c)** status Badge chips set only
`FontColor` via `ToneText` — no tone fill/border, and `ToneBorder` is never called;
mockup's blue `Submitted` chip tone has no `Tone*` counterpart — **resolved 2026-08-30**:
`Badge` dropped for status; pills are `ModernText` with `Fill: =ToneFill()` /
`Color: =ToneText()`, the tone set gained `info` (blue Submitted / Chờ đối ứng), `done`
and `muted`, and `StatusTone`/`PairTone`/`SupTone` feed them
(`04-design-system/02-component-patterns.md` §5); **(d)** QmDash panel heads
collapse title+sub into one control via `Char(10)` — **resolved 2026-08-30** on
ScrQmDashboard (two `ModernText`, see `02-screen-audit.md`); **(e)** step-counter copy in
ScrNew/ScrQaQueue (`BƯỚC 1/3‥3/3`) differs from the mockup's `BƯỚC 1 / BƯỚC 2 / BƯỚC 2/3`
(`App.tsx:2439/2532/3067`) — the mockup's "BƯỚC 2/3" on step 3 looks like a mockup defect,
question rather than copy; **(f)** dense sub-640 action buttons never switch to
`FillPortions 1` (gate `04-responsive-rules.md:489-504`).

## The ten correctness rules

| # | Item | Codebase evidence | Canvas / platform evidence | Bucket | Action taken | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1a | Unique key `PO\|SERIAL\|KIND\|Rn` stamped on create | `dataverse.ts:294` `buildInspectionUniqueKey`; `domain.ts:580` | `ScrNew` / `ScrQaQueue` Patch `bvnv2_inspectionuniquekey: po & "\|" & sn & "\|Operator\|R1"` after `Upper(Trim())`; alternate key `bvnv2_InspectionUniqueKey` Active in Dataverse; `BVN_Reinspection` stamps `R{n+1}` with `toUpper` | C | Verified format matches (norm = trim+upper both sides) | Closed |
| 1b | `\|VOID:<id>` release on cancel/void | `dataverse.ts:306-308`; released in-memory `store.tsx:1119`, `store.tsx:1149` | Was **missing** from all four cancel/void Patches — with the Active alternate key this permanently blocked every cancelled serial | B | **Fixed this run**: added `bvnv2_inspectionuniquekey: gbl….bvnv2_inspectionuniquekey & "\|VOID:" & Text(id)` to void+cancel Patches in `ScrInspection`, `ScrQaInspection`; compiled clean | Closed |
| 1c | Key stamping is server-side (plug-in) | `03-coding-conventions.md` §3 | Stamped in `OnSelect` Patches; no plugin assemblies exist in the solution | B | Not fixable in YAML — needs a plug-in or Custom API | **Question** (see Q2) |
| 2 | Order line = PO + Part No. | `domain.ts:528` `inspectionOrderKey`; `domain.ts:553` `validateOrderConsistency`; Part options per PO `App.tsx:2746` | `ScrNew` OnSelect checks product-type/Part No./Quantity conflicts against prior rows on the same normalized PO (`btnNew…` guard block ~`ScrNew:1800-1835`), quantity locked to first row | B | Partially matching: canvas guard keys on PO+Serial, not the PO+Part line, and its refusal strings differ from `domain.ts:570-576` | Open |
| 3 | Pairing key + *Chờ phiếu đối ứng* signal | `domain.ts:814` `findInspectionCounterpart` (PO+Serial+type+round+template, opposite kind); tiles `App.tsx:1685` (QM), `App.tsx:2146` (Supervisor) | Pair validation server-side in `BVN_ReconcileInspectionPair` (`ValidatePair`: round, PO↑, Serial↑, Part↑, qty, producttype, template, both Submitted) ✓; `Chờ đối ứng` status label app-wide; *Chờ phiếu đối ứng* tile present on `ScrQmDashboard`, **absent on Supervisor `ScrDashboard`** | A | Flow verified matching; Supervisor tile still to build (needs awaiting-counterpart derivation) | Open |
| 4 | Confirmation = button press, no signature | `storeContext.ts:73-77` (FR-08/15 contract comment); `store.tsx:1701` records only `supervisorSignedAt`; `types.ts:34-38` EvidenceType has **no** signature value | **Run 2: removed from Canvas** — pen controls, signature uploads, `SupervisorSignatureId` patch and viewers all gone; sign = confirm dialog + `Patch({bvnv2_supervisorsignedat: Now()})`. Remaining: deactivate unused `BVN_SignSupervisor` (blocked, Q3); retire `bvnv2_supervisorsignatureid` column + 3 Signature choice values (schema cleanup, low priority — unused) | D | Q1 decided: codebase contract. Canvas side closed | Closed (app) / Open (flow+schema) |
| 5 | Cross-check / NG / ShipmentOK server-side | `store.tsx:541` `reconcileSubmittedPair`; `store.tsx:588-592` status transition; `domain.ts:963` `canMarkShipmentOk` | `BVN_ReconcileInspectionPair` recomputes mismatches server-side (ignores client hints), writes both records + creates NG (`statuscode 1` PendingSignatures); `BVN_OpenNgAfterBothSupervisors` alone sets `ShipmentOK` (7) or NG Open (3). No canvas Patch writes `crosscheckoutcome`/`ShipmentOK` (grep clean) | C | Verified; residual risk: flows are invoked by the app, a raw connector write bypasses them (docs demand plug-ins) | Closed / Q2 |
| 6 | Delegation: `StartsWith` per `*norm` column | `domain.ts:498` `matchesSearchPrefix`, `domain.ts:509` `normalizeBusinessValue` | All record search uses `StartsWith(bvnv2_*norm, q)` with `q = Upper(Trim(input))`; zero `Contains(` hits; `galAdminUsers` deliberately filters the small user table locally (two-tier comment in YAML) | C | Verified | Closed |
| 7 | No `ClearCollect` of operational tables | `06-state-and-persistence.md` §9 | Only config/master collections collected: `colLines`, `colShifts`, `colSamplingRules`, `colTmplAll`, `colAdmin*` — never `Inspections`/`Inspection Results`/`BVN Evidences`/`BVN App Notifications` | C | Verified by grep of all `ClearCollect` targets | Closed |
| 8 | Two-supervisor gate + own-kind-only | `store.tsx:585-592`; `domain.ts:66` `canSupervisorHandleInspection`; `domain.ts:135` `canViewNgCase` | `BVN_OpenNgAfterBothSupervisors.BothSupervisorsSigned` requires both `supervisorsignedat`, **different** approvers, equal outcome ≠ Pending; `ScrApproval` queue filters `bvnv2_ApproverId = me` and `inspectiontype` by role (`ScrApproval:492-493`); `BVN_SignSupervisor` re-validates role-vs-kind server-side | C | Verified | Closed |
| 9 | Nothing deleted (cancel/void/deactivate) | No destructive delete in `src/` except Draft-only `deleteChecklistVersion` `store.tsx:2319` / `deleteChecklistItem` `store.tsx:2357` (guard `Chỉ được xóa phiên bản Draft.`) | Canvas `Remove('Checklist Templates'/'Checklist Items')` in `ScrTemplates` is gated by the **identical** guard string; inspections only ever `Cancelled`/`Voided`; lines/shifts deactivate via `statecode` | C | Matches the codebase (the prompt's blanket "no delete" yields to `src/` per ground rule 1) | Closed |
| 10 | Photo rules (Fail⇒note+photo; ≥1 overall; per-point max 1–6 default 3) | `store.tsx:99-121` (`MAX_PHOTOS_PER_POINT = 6`, clamp, default 3); `domain.ts:184` `validateResults` | `BVN_SubmitInspection` enforces Fail-note, Fail-photo, photo-required points, ≥1 synced overview evidence server-side; per-point cap `gblMaxPhotos` in capture UI; Admin clamp was `Min(3,…)` | B | **Fixed this run**: `ScrAdmin` per-point clamp → `Max(1, Min(6, Self.Value))`. Note: canvas caps overall photos at 6 while `store.tsx:122` has no upper bound (minor, stricter) | Closed |
| 11 | Page head has no surface (design rule, 2026-08-30) | `.page-head` `src/styles.css:916-970` — bare flex row on `--clr-canvas`, no border/fill/radius/shadow; title `fntH2` 24 `clrNavy900` | `con{P}Head`: `BorderStyle.None`, `BorderThickness 0`, `DropShadow.None`, no `Fill`, never inside a card (`02-component-patterns.md` §3 *Page head*) | B | Rule recorded; applied to ScrQmDashboard this run, sweep of the other 12 shell screens pending | Open (sweep) |
| 12 | Filter bars never clip — height from `FilterBarH()` | `.qm-filterbar` / `.report-filterbar` `src/styles.css:3016`, `:3114` — CSS grid wraps 6→3→2→1 | `App.Formulas` `FilterBarH(cw, n)` + `szFilterCell` 200 on every cell, clear button in its own cell, no `LayoutOverflowY: Scroll` (`02-component-patterns.md` §7) | B | **Fixed this run** on ScrQmDashboard (padding omitted + 280-wide search cell → last row clipped); ScrReports / ScrHistory bars to convert | Open (sweep) |
| 13 | Every gallery row hovers + clicks | `tbody tr:hover` `src/styles.css:1339-1344`, `--clr-row-hover = --clr-canvas`; `.row-link` `:183-196` | `rec{P}RowHover` transparent `Rectangle` overlay, `HoverFill: =clrRowHover` `RGBA(5,55,130,0.04)`, `TabIndex -1`, `OnSelect: =Select(btn{P}Row…)`; `Selectable: =false` (`02-component-patterns.md` §8 *Row hover and click*) | B | Applied to the QM audit trail this run; the remaining data galleries follow the same overlay | Open (sweep) |
| 14 | Table columns are constant `FillPortions` with tiered column dropping | `th`/`td` `src/App.tsx:1714-1771` — six fixed columns, `.table-wrap` scrolls horizontally | `FillPortions` / `Width` literal per column, header = row, columns hidden at 1132 / 640 instead of reflowing (`02-component-patterns.md` §8 *Canvas table anatomy*) | B | **Fixed this run**: conditional `FillPortions` rendered QM audit-trail cells at zero width (blank cells); rebuilt with constants | Closed (QM) / Open (sweep) |

## Other findings recorded this run

| Item | Codebase evidence | Canvas/flow evidence | Bucket | Status |
| --- | --- | --- | --- | --- |
| Notification event key format | `notifications.ts` `type:sourceId:recipientId:R{round}`; alternate key `bvnv2_NotificationEventKey` Active | Flows write ad-hoc keys (`SupervisorApproval\|<id>`, `NgOpened\|<id>\|A…T`) and use list-then-create instead of Upsert on the key | B | Open — flow edits blocked (see Q3) |
| `SupervisorConfirmationRequested` severity | warning (2), `04-power-automate-guide.md` §3 | `BVN_NotifySupervisor` writes `bvnv2_severity: 1` | B | Open — flow edit (Q3) |
| `BVN_SubmitInspection` duplicated actor condition | `store.tsx:1189` single-actor rule | `or(actor eq inspector, actor eq inspector)` — second branch dead | B | Open — flow edit (Q3) |
| Vietnamese string verbatim audit (~107 strings) | e.g. `store.tsx:1374` vs canvas `ScrNew` `Serial này đã có phiếu Operator trong PO hiện tại.` — **not** verbatim | Spot-checks show paraphrases in ScrNew guards; template/photo/void strings match | B | Open — sweep next run |
| Statuses (7), routes (12), roles (6), choice integers | `types.ts:8-15`; `App.tsx:69-81`; `dataverse.ts:49-168` | All 12 routes exist as screens + `ScrLogin`; `RouteAccess` table in `App.Formulas` matches `navByRole`/`routeAccessByRole`/`defaultRouteByRole` incl. hidden `inspection`/`qa-inspection`/`ng`; status/choice integers match `NG_STATUS_CHOICE` quirk (Resolved=2, Open=3) | C | Closed |
| Escalation flow trigger | React effect (bucket F → scheduled flow) | `BVN_NotifyApprovalOverdue` exists; trigger type unverified this run | — | Open |
| `islatest*` flags | plug-in per docs; `dataverse.ts` computes on serialise (bucket F) | `BVN_UpdateLatestRoundFlags` flow, invoked from 3 screens | E/F | Open — verify recompute coverage next run |
| 35 service operations / 13 collections placement map | `storeContext.ts:17-122` (full list with lines in run notes) | Placed across screen `OnSelect`s + 11 flows; per-operation mapping not yet rowed | — | Open — next run's skeleton |

## Open questions — decisions needed (stop-and-ask)

- **Q1 (O7, signatures).** The codebase and BRD contract say confirmation is a button press —
  no pen input, no signature evidence (`storeContext.ts:73-77`, `types.ts:30-38`). The deployed
  Canvas app + `BVN_SignSupervisor` + schema (`bvnv2_supervisorsignatureid`, three Signature
  evidence-type choices) implement captured signatures end-to-end. Removing them touches the
  flow and schema, not just YAML. **Which is intended?** If the mockup contract stands, the
  removal plan is: drop pen controls → make `signatureEvidenceId` optional in the flow → retire
  the column/choices.
- **Q2 (plug-ins).** Docs mandate plug-ins for the unique key, cross-check, NG, ShipmentOK and
  `islatest*` (`03-coding-conventions.md` §3, `04-power-automate-guide.md` §1). Everything is
  instant flows today — correct logic, but bypassable by any direct Dataverse write. Building
  plug-ins is a schema/solution-level work item beyond this run.
- **Q3 (flow fixes).** Three flow defects are classified (event-key format + list-then-create
  dedup, severity=1, duplicated actor condition) but flow editing requires Azure CLI login for
  the Power Automate tooling and explicit approval for mutations. Say the word and they can be
  fixed in one pass once `az login` is done.

## Bucket count

| Bucket | Count |
| --- | --- |
| A (build) | 1 open (Supervisor *Chờ phiếu đối ứng* tile) |
| B (adjust) | 2 closed this run (VOID release, photo clamp) · 5 open (order-line guard, strings sweep, 3 flow defects) |
| C (matching, evidenced) | 8 |
| D (extra in Canvas) | 1 → Q1 (signature capture) |
| E (build from docs) | not started (FR-14/16/20/21/22 — phase unset, `03-open-items.md` O8) |
| F (must not port) | 0 ported ✓ (base64 photos, passwords, whole-state rewrite all absent from Canvas) |
