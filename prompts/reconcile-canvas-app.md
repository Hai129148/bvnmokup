# Reconcile the Canvas App against this codebase

You are bringing a Power Apps Canvas App to **100 % behavioural parity** with the **BVN
Online Checklist 16 Point** mockup in `src/`, using `docs/` as the specification of what
that parity means.

This is not a one-way build. Every run is a **comparison**: inventory the codebase, read
what the Canvas App actually does today, classify every difference, then close it. A
feature that exists in `src/` and not in Canvas gets built. A feature that exists in both
gets adjusted until Canvas matches the codebase. Nothing is assumed to match because it
was built in an earlier run.

## Ground rules

1. **The code is the source of truth.** Where this prompt, `docs/`, or the Canvas App
   disagree with `src/`, the code wins. `docs/` is the map; `src/` is the territory.
   If `docs/` is wrong, fix the document in the same run and say so.
2. **Parity means behavioural parity, not literal translation.** The mockup is a browser
   app; Canvas is not. §"What must NOT be ported" lists the only sanctioned differences.
   Everything outside that list must match.
3. **Evidence before assertion, in both directions.**
   - Never claim the codebase does something without a `file.ts:line` citation.
   - Never claim the Canvas App does something without having read the `.pa.yaml`.
     "It was built last run" is not evidence.
4. **Never guess a Canvas control, property or enum name.** Run `list_controls` and
   `describe_control` and copy the `Enum name:` line verbatim. Two traps already
   documented: `Badge`'s enum type is `BadgeCanvas.Appearance`, not `Badge.Appearance`;
   `Badge` uses `FontColor`/`FontSize` where every other modern control uses
   `Color`/`Size` (`docs/04-design-system/02-component-patterns.md` §5).
5. **Sync before you read, compile after you write.** If a coauthoring session is active,
   call `sync_canvas` on the app directory before reading any `.pa.yaml`, or you will edit
   stale YAML. Call `compile_canvas` after each screen or rule group — never batch several
   screens and compile once.
6. **Vietnamese user-facing strings are copied verbatim** from the code. There are ~107 of
   them across `src/domain.ts` and `src/store.tsx`. Do not translate, paraphrase, or
   invent a friendlier variant. `docs/01-technical/03-domain-rules-reference.md` lists the
   refusal messages against the rule that emits them.
7. **Ask rather than diverge.** If parity is impossible on the platform, or the codebase
   and BRD disagree, write the question into the parity ledger and stop that item. Do not
   invent a compromise silently.
8. **Work in verified increments.** One screen or one rule group at a time: compare →
   change → compile → update the ledger. A long unverified run is worse than a short
   verified one.

## What already exists

Read `docs/README.md` and `docs/00-conventions.md` first, then the specific documents
below as you need them.

| Document | Use it for |
| --- | --- |
| `docs/05-power-platform/01-authoring-guide.md` | **Primary build spec.** Aesthetic direction, visual contract, layout strategy, named state, control naming, cross-screen contracts, YAML conventions |
| `docs/05-power-platform/02-dataverse-binding.md` | Logical names, choice integers, alternate keys, delegation rules |
| `docs/05-power-platform/03-coding-conventions.md` | Power Fx style, where each operation belongs (app / flow / plug-in), review checklist |
| `docs/05-power-platform/04-power-automate-guide.md` | Flow inventory, evidence upload, export, platform limits, migration order |
| `docs/04-design-system/01-design-tokens.md` | Every colour as `RGBA()`. **Never invent a palette** |
| `docs/04-design-system/02-component-patterns.md` | Control mapping per UI block |
| `docs/04-design-system/03-screen-inventory.md` | Per-screen layout, reflow, role variants, control-name prefixes |
| `docs/04-design-system/04-responsive-rules.md` | **Normative.** §10 is a completion gate — a screen that fails it is not finished |
| `docs/01-technical/03-domain-rules-reference.md` | Every business rule and its exact refusal message. **The acceptance criteria** |
| `docs/01-technical/02-data-model.md` | Table and column dictionary, keys, choice sets |
| `docs/01-technical/04-security-and-rbac.md` | Role tables and what each write enforces |
| `docs/03-app-logic/` | Routing, state machine, order sessions, checklist editor, cross-check engine, templates, admin, metrics |
| `docs/06-brd-alignment/02-traceability-matrix.md` | FR-01…FR-22 verdicts. Tells you what is deliberately *not* in the mockup |

## The reconciliation loop

Run this loop every time. Do not skip the inventory because a previous run did one.

```text
1. INVENTORY   Enumerate the codebase surface from src/, using docs/ as the checklist.
2. OBSERVE     Read the Canvas App as it actually is: sync_canvas, then the .pa.yaml
               files, data sources, and App.Formulas.
3. CLASSIFY    Put every item in exactly one bucket A-F below.
4. FIX         Close bucket A and B items, one increment at a time.
5. VERIFY      compile_canvas; re-read what you wrote; tick the acceptance criteria.
6. RECORD      Update the parity ledger with evidence for every item you touched.
```

### Classification buckets

| Bucket | Situation | Action |
| --- | --- | --- |
| **A** | In the codebase, **absent** from Canvas | **Build it**, to the codebase's behaviour and the docs' visual contract |
| **B** | In both, but **behaviour differs** | **Adjust Canvas** until it matches the codebase. The codebase is never adjusted to match Canvas |
| **C** | In both and **matching** | Record the evidence that proves it. Do not touch |
| **D** | In Canvas, **absent** from the codebase | Extra behaviour is also non-compliance. Remove it, unless it is a bucket-E item — then justify it in the ledger |
| **E** | Required by BRD v0.3 but **deliberately not in the mockup** | Build it from the docs, not from the codebase. These are FR-14, FR-16 (publication), FR-20, FR-21, FR-22 — see §"Build these from the docs" |
| **F** | A **sanctioned mockup-only construct** | Do **not** port. Implement the documented Power Platform target instead — see §"What must NOT be ported" |

Every item you inventory ends in exactly one bucket. An item you could not classify is a
question for the ledger, not a guess.

## What to compare — the inventory checklist

These counts come from the code as of this prompt. **Re-count them**; if a number has
moved, the codebase changed and the newer number wins.

| Surface | Size | Source of truth | Canvas counterpart |
| --- | --- | --- | --- |
| Service operations | **35** | `src/storeContext.ts` | Power Fx named formulas, flows, plug-ins — placement per `03-coding-conventions.md` §3 |
| Read collections | **13** | `src/storeContext.ts` | Data source bindings and filters |
| Pure business rules | **46** in `domain.ts` + **6** in `storeLogic.ts` | `src/domain.ts`, `src/storeLogic.ts` | Named formulas or plug-ins |
| Screens / routes | **12** | `Route` union, `src/App.tsx:69` | One screen each; names and prefixes in `03-screen-inventory.md` |
| Role → menu / route / landing | 3 tables × 6 roles | `src/App.tsx:914-936` | Role collection checked in `OnVisible` |
| Inspection statuses | **7** | `src/types.ts:8` | `statuscode` choice, PascalCase match |
| Dataverse tables | **15** | `DataverseSnapshot`, `src/dataverse.ts` | Tables and columns per `02-data-model.md` |
| Choice sets | 13 | `src/dataverse.ts:49-168` | Integer values must match exactly |
| Validation messages | ~107 Vietnamese strings | `src/domain.ts`, `src/store.tsx` | Verbatim in the app or the flow response |
| Notification types | 5, one deliberately unshown | `src/notifications.ts` | `bvnv2_notification` rows + flow |

For each row: enumerate the items, find each one in the Canvas App, classify, act.

### Rules that decide correctness, not just appearance

Check these explicitly every run. Each has bitten a previous implementation or is called
out in the docs as a silent-failure risk:

1. **Business key** `PO | SERIAL | KIND | Rn` as a Dataverse alternate key, including the
   `|VOID:<id>` suffix that releases the key for cancelled and voided rows. Get this wrong
   and a serial is permanently unusable.
2. **Order line is `PO + Part No.`** (FR-10). Quantity, Operator progress and QA sampling
   target all belong to the line, not the PO. The Part No. control must offer the values
   already on that PO.
3. **Pairing key is PO + Serial + product type + round + template** (FR-12), plus the
   opposite kind. Records that cannot pair must surface as *Chờ phiếu đối ứng* — without
   that signal they wait silently for ever.
4. **Confirmation is a button press** recording identity and timestamp (FR-08, FR-15).
   No pen input, no signature image, no signature evidence type. Copy must not say
   *duyệt* or *approve*.
5. **Cross-check, NG creation, `ShipmentOK` and the unique key must be server-side.**
   A `DisplayMode.Disabled` button is a courtesy, not a control.
6. **Delegation.** `StartsWith` per `*norm` column, never `Contains` over a concatenated
   string; never normalise the column, only the input. An undelegable filter returns
   partial results **with no error**.
7. **Never `ClearCollect()` an operational table** — `bvnv2_inspection`,
   `bvnv2_inspectionresult`, `bvnv2_evidence`, `bvnv2_notification` all grow without bound.
8. **Two Supervisor confirmations gate NG visibility and Shipment OK**, and each
   Supervisor may act only on their own kind of record.
9. **Nothing is deleted** — cancel, void, deactivate, archive. No screen has a delete
   affordance.
10. **Photo rules**: Fail needs a note and ≥1 photo; ≥1 overall photo per submission; the
    per-point maximum is Admin-set within 1–6, default 3; no point requires a photo purely
    because of its number.

### What must NOT be ported (bucket F)

These are deliberate mockup-only constructs. Porting them literally is a defect. Source:
`docs/01-technical/06-state-and-persistence.md` §9 and `01-architecture-overview.md` §7.

| Mockup construct | What Canvas must do instead |
| --- | --- |
| Base64 photos inside the record | Files in SharePoint `lib_Evidence` + a `bvnv2_evidence` metadata row, uploaded by a flow |
| Passwords on `bvnv2_userprofile` | Entra ID; the password columns do not exist |
| Whole state rewritten on every change | Per-record `Patch()` / flow writes |
| `islatest*` computed on serialise | Maintained by a plug-in |
| Escalation as a React effect | Scheduled Power Automate flow |
| Notification cap of 200 rows | A retention policy |
| `localStorage` and its quota error | Dataverse; but the **rule** it protects stays — a confirmation that was not stored must never be treated as given |
| Promise-based `AppDialogProvider` | Canvas has no promises: each dialog use site wires its own confirm action |

### Build these from the docs (bucket E)

BRD §5 defers these to the Canvas build, so the mockup has no counterpart. Absence from
`src/` is **not** a reason to skip them:

| FR | Deliverable | Spec |
| --- | --- | --- |
| FR-14, FR-21 | Real email / Teams delivery with a configurable recipient list; immediate Fail alert on capture | `04-power-automate-guide.md` |
| FR-20 | True `.xlsx` and PDF export, replacing CSV and browser print | `04-power-automate-guide.md` |
| FR-16 | Publish `ShipmentOK` to Interlock / Delivery over the reserved interface | `02-dataverse-binding.md` |
| FR-22 | Warehouse (Phase 2) roles, screens and workflow on the existing `stage` field | `06-brd-alignment/` |

Confirm scope before building these — `06-brd-alignment/03-open-items.md` O8 records that
BVN has not yet set their target phase.

## Order of work

Later steps depend on earlier ones being verified, so do not reorder:

1. **Data layer** — tables, columns, choice integers, alternate keys, `*norm` columns.
   Nothing above this is testable until the schema matches `02-data-model.md`.
2. **Server-side rules** — cross-check, NG transitions, `ShipmentOK`, unique key,
   `islatest*`. Plug-ins or Custom API, never client-only.
3. **Named formulas** — design tokens, label maps, and the pure rules from `domain.ts`.
4. **Screens** — in the order of `03-screen-inventory.md`, one at a time, compiling after
   each and applying the `04-responsive-rules.md` §10 gate before calling it done.
5. **Flows** — notifications, escalation, evidence upload, export.
6. **Role gating** — menu, reachable routes, landing screen, record-level visibility.

## The parity ledger

Maintain `docs/07-canvas-parity/01-parity-matrix.md` in this repository (create the folder
on the first run). It is the deliverable that outlives the session.

One row per inventoried item:

| Item | Codebase evidence | Canvas evidence | Bucket | Action taken | Status |
| --- | --- | --- | --- | --- | --- |
| `submitInspection` | `store.tsx:1176` | `BvnSubmitInspection` flow | B | Added the PO-quantity guard, which was missing | Closed |
| `Chờ phiếu đối ứng` tile | `domain.ts` `findInspectionsAwaitingCounterpart` | — | A | Built on `ScrDashboard` | Closed |

Rules for the ledger:

- **Every row cites both sides.** A row with no Canvas evidence column is unverified, not
  matching.
- **Open questions are rows too**, with `Status: question` and the specific decision needed.
- Follow the house style of `docs/06-brd-alignment/02-traceability-matrix.md`: front-load
  the table, keep prose short, cite `file:line`.
- Finish with a count by bucket, so the next run starts from a number rather than a
  feeling.

## Verification before you finish

Report the result of each:

1. `compile_canvas` succeeds with no errors.
2. Every one of the 12 routes exists as a screen, with the control-name prefix from
   `03-screen-inventory.md`, and every prefix is unique.
3. All 35 service operations are placed, and the four that must be server-side
   (`03-coding-conventions.md` §3) are in a plug-in or flow, not in `OnSelect`.
4. Every colour in the app appears in `01-design-tokens.md`. Grep the YAML for a hex
   literal — there should be none.
5. Every Vietnamese string in the app matches the codebase byte for byte. Spot-check ten
   against `03-domain-rules-reference.md`.
6. The ten correctness rules above each have a ledger row with evidence.
7. `04-responsive-rules.md` §10 passes on every screen you touched.
8. No bucket-F construct was ported; no bucket-D leftover remains.
9. The ledger has no row without Canvas evidence.
10. `npm test` still passes in this repo — you should not have touched `src/`; if you did,
    justify it, because the codebase is the source of truth and changing it changes the
    target.

## Stop and ask

Bring these back rather than deciding alone:

- The codebase and BRD v0.3 disagree on a rule (the matrix says which requirements were
  reconciled and how).
- Parity is impossible on the platform — a delegation limit, a missing control capability,
  a governance constraint.
- An item would need a schema change beyond `02-data-model.md`.
- A bucket-E scope question, especially FR-16 and FR-22, whose phase BVN has not set.
- **O7 is still open**: whether ISO requires a captured signature. Today the answer is a
  confirm button. If it changes, only the capture UI returns — the audit fields do not move.

## How to invoke this

From the directory containing `App.pa.yaml`, with this repository available:

```text
Follow prompts/reconcile-canvas-app.md.
Canvas app: <path to the .pa.yaml workspace>
Scope this run: <all | data layer | screens: ScrDashboard, ScrInspection | flows>
```

If no scope is given, run the full loop but **fix only the highest-risk bucket A and B
items first** — the ten correctness rules above — and leave the rest classified in the
ledger for the next run. A complete, honest ledger with three items fixed is worth more
than an unverified claim that everything matches.
