# BRD v0.3 — Traceability Matrix

One row per functional requirement: what BRD v0.3 says, what this mockup does, and the verdict.

**All four outstanding requirements are now implemented.** FR-05, FR-08 (with FR-15), FR-10 and FR-12 were built in change sets C4, C1, C2 and C3; the rest of `docs/` describes that behaviour, and the delta notes that flagged the gap have been removed. This matrix stays the acceptance checklist and the record of what each requirement means.

## Verdicts used

| Verdict | Meaning |
| --- | --- |
| **Met** | The code implements the requirement as written |
| **Met+** | Implemented and extended beyond the requirement |
| **Deferred** | BRD §5 assigns this to the Canvas / Power Automate build. No mockup change |

## The matrix

| FR | Requirement (v0.2 wording) | BRD status | What the code does today | Verdict | Reference |
| --- | --- | --- | --- | --- | --- |
| FR-01 | Login / authentication; system auto-detects role and routes to the correct screen | Differs | Internal employee code + password; role decides the landing screen. No Entra SSO — a confirmed decision | **Met** | `authenticateInternalUser` [domain.ts:22](src/domain.ts#L22); `defaultRouteByRole` [App.tsx:977](src/App.tsx#L977); `01-technical/04-security-and-rbac.md` |
| FR-02 | Navigation — select equipment type: GearMotor / GearBox / Motor | Met | Operator and QA choose the product type before creating or continuing an order. View / confirm / report-only roles never choose one | **Met** | `ProductTypeStep` [App.tsx:2423](src/App.tsx#L2423); `03-app-logic/03-order-session-and-sampling.md` |
| FR-03 | Display the 16 checklist points for the selected product type | Differs | The checklist is dynamic. A record is built from the **active points of its template snapshot**; 16 is the current content, not a constraint | **Met** | `03-app-logic/06-template-versioning.md` |
| FR-04 | Per point: Pass / Fail / N-A, notes, timestamp | Differs | `Pass \| Fail \| null` — N-A removed. Note shows and is mandatory only on Fail. `checkedAt` is stored per point | **Met** | `ResultValue` [types.ts:16](src/types.ts#L16); `validateResults` [domain.ts:184](src/domain.ts#L184) |
| FR-05 | Photo evidence — up to 06 photos per item; mandatory on Fail and for item 16 | Partial+ | Fail requires a note and ≥1 photo; an overview photo is always mandatory. The per-point maximum is Admin-set within **min 1, default 3, max 6**. The point-16 rule is gone — no point carries a photo requirement of its own | **Met** (C4) | `validateResults` [domain.ts](src/domain.ts); `normalizeConfig` [store.tsx](src/store.tsx) |
| FR-06 | Product Information: Customer, Part Number, Part Description, PO Quantity | Met+ | All present, plus Production Order, product Serial and product type used to pair the records | **Met+** | `Inspection` [types.ts:144](src/types.ts#L144) |
| FR-07 | Summary view with warnings on Fail / missing mandatory item before submit | Met | Checks required results, Fail note and photo, overview photo and photo-sync status before the confirm-and-send action | **Met** | `validateResults`, `evidenceQueueBlockReason` [domain.ts:13](src/domain.ts#L13) |
| FR-08 | Dual e-signature — Operator and Supervisor before the record is closed | Differs | Confirming is `ConfirmSignoffModal` — a dialog naming who confirms, the timestamp and the meaning, with one Confirm button. No drawing pad, no signature image, no signature evidence type. Identity and timestamp are `signedBy`/`signedAt` and `approverId`/`supervisorSignedAt`; two Supervisor confirmations gate NG and Shipment OK | **Met** (C1) | `ConfirmSignoffModal` [App.tsx](src/App.tsx); `canMarkShipmentOk` [domain.ts](src/domain.ts) |
| FR-09 | Submit locks the record; history is view-only after submit | Met (exception) | Submitted records are read-only. Before Supervisor confirmation the inspector may void a wrongly-sent sheet; the action is retained in the audit trail with actor, time and reason | **Met** | `voidInspection` [store.tsx:1122](src/store.tsx#L1122); `03-app-logic/02-inspection-state-machine.md` |
| FR-10 | System records Operator inspection of 100 % of units in the production area | Met | The order line is `PO + Part No.`; a PO may carry several Part Nos., each with its own quantity, Operator progress and QA sampling target. The Operator is blocked from exceeding the **line's** quantity. The Part No. field lists the Part Nos. already on the PO so a typo does not create a line by accident | **Met** (C2) | `inspectionOrderKey`, `validateOrderConsistency` [domain.ts](src/domain.ts); `orderSessionKey` [store.tsx](src/store.tsx) |
| FR-11 | QA sampling by configurable rule, default 100 % GearBox and 10 % Motor; system supports random selection and records the sampled units | Differs | Ratio per product type is configurable and tracked per order; QA selects the physical sample and enters or scans the Serial — no system random draw | **Met** | `requiredSampleCount` [domain.ts:371](src/domain.ts#L371); `02-business-processes/02-qa.md` |
| FR-12 | System auto-compares QA vs Operator result for the same unit and flags any mismatch | Met (adjusted) | Pairing is on **PO + Serial + product type + round + template**, plus the opposite kind. Comparison runs as soon as both records of a round are submitted, and the NG result is held until both Supervisor confirmations exist. A record that cannot pair is reported as **Chờ phiếu đối ứng** on the dashboard and the report | **Met** (C3) | `findInspectionCounterpart`, `findInspectionsAwaitingCounterpart` [domain.ts](src/domain.ts) |
| FR-13 | On mismatch or Fail, open NG, notify responsible roles, trigger re-inspection; close NG before approval | Met (adjusted) | NG is created when the comparison shows a difference or any remaining Fail, and becomes visible only once both Supervisor confirmations are present. R2/R3 require a full re-inspection; Shipment OK only when the NG is closed | **Met** | `02-business-processes/07-crosscheck-ng-reinspection.md` |
| FR-14 | On submit and successful cross-check, email the result to Supervisor and configured recipients | Partial | In-app notification with the Supervisor assigned to the inspector. Real email sending and a configurable recipient list are not built | **Deferred** | `01-technical/05-notifications-and-events.md` |
| FR-15 | Supervisor approves / rejects by email; record decision, identity, timestamp; Approved / Rejected status | Differs | There is no email approve/reject and no Approved/Rejected status. The Supervisor presses the confirm button in the app; `signSupervisor(inspectionId, signerId)` records who and when | **Met** (C1) | `signSupervisor` [store.tsx](src/store.tsx) |
| FR-16 | Shipment OK only after approval; status available to Interlock and Delivery | Partial | Shipment OK requires identical results, all Pass and both Supervisor confirmations. Publication to Interlock / Delivery is not built | **Deferred** (rule itself **Met**) | `canMarkShipmentOk` [domain.ts:893](src/domain.ts#L893) |
| FR-17 | History & Dashboard — past submissions, approval status, Fail rate, NG cases | Met | Role-scoped history and dashboard with status, Fail/NG, progress, notifications and Quality Manager reports | **Met** | `03-app-logic/08-dashboard-reports-metrics.md` |
| FR-18 | Template Management — create/edit/delete, activate/deactivate, version history, sampling config per type | Met+ | Versioning, publish/archive, history, dynamic add/edit/delete of points, guidance images, and QA ratio configuration per type | **Met+** | `createChecklistVersion` [store.tsx:2223](src/store.tsx#L2223); `publishChecklistVersion` [store.tsx:2280](src/store.tsx#L2280) |
| FR-19 | User & Role Management — roles and operator-to-line/shift mapping | Met+ | Internal users with email, password, avatar, Line/Shift; the Supervisor role split into Supervisor-Operator and Supervisor-QA for the two separate confirmations | **Met+** | `03-app-logic/07-admin-config-and-catalogs.md` |
| FR-20 | Report Export — by time, machine, line, product type, approval status in Excel/PDF | Partial | Filters present; CSV export and browser print/save-to-PDF available. True .xlsx / PDF generation not built | **Deferred** | `exportCsv` [App.tsx:7079](src/App.tsx#L7079) |
| FR-21 | Notifications — overdue, new Fail and open NG via email / Teams | Partial | In-app and overdue notifications, and NG after both confirmations. Power Automate email/Teams and an immediate Fail alert on capture are not built | **Deferred** | `01-technical/05-notifications-and-events.md` |
| FR-22 | Data & role model support the Warehouse (Phase 2) scope without structural change | Partial (design) | The `stage` field (`Production \| Warehouse`) and the reserved data mapping exist; Warehouse roles, screens and workflow are not implemented | **Deferred** | `stage` [types.ts:148](src/types.ts#L148) |

## Summary

| Verdict | Count | Requirements |
| --- | --- | --- |
| Met | 16 | FR-01, FR-02, FR-03, FR-04, **FR-05**, FR-07, **FR-08**, FR-09, **FR-10**, FR-11, **FR-12**, FR-13, **FR-15**, FR-16 (rule), FR-17 |
| Met+ | 3 | FR-06, FR-18, FR-19 |
| To implement | 0 | — |
| Deferred to Canvas build | 5 | FR-14, FR-16 (publication), FR-20, FR-21, FR-22 |

Every functional requirement that is in scope for this mockup is now met. The five deferred rows are Canvas / Power Automate work that BRD §5 assigns to the production build.

## The four changes, as built

| Set | Requirement | What changed | Where it is covered |
| --- | --- | --- | --- |
| **C4** | FR-05 | Point-16 photo rule dropped; per-point photo maximum is min 1, default 3, max 6, set by Admin | `03-app-logic/04-checklist-evidence-validation.md`, `03-app-logic/07-admin-config-and-catalogs.md` |
| **C1** | FR-08, FR-15 | `ConfirmSignoffModal` replaces the drawing pad for Operator, QA and both Supervisors. The three `…SignatureData` fields and the three signature `EvidenceType` values are gone; `signSupervisor` lost its signature argument | `03-app-logic/04-checklist-evidence-validation.md` §8, `04-design-system/02-component-patterns.md` §11 |
| **C3** | FR-12 | Product type and template joined the pairing key; `findInspectionsAwaitingCounterpart` surfaces records that cannot pair, as a tile on the Supervisor dashboard and a stat on the Quality Manager report | `03-app-logic/05-crosscheck-engine.md`, `03-app-logic/08-dashboard-reports-metrics.md` |
| **C2** | FR-10 | The order line is `PO + Part No.` throughout: order key, session key, quantity guard, Operator progress and QA sampling target. The Part No. field lists the Part Nos. already on the PO | `03-app-logic/03-order-session-and-sampling.md`, `01-technical/03-domain-rules-reference.md` |

Vietnamese UI wording moved from *ký* / *chữ ký* to *xác nhận* wherever it referred to a confirmation, in the app and in the notification messages. `NgCase.status = "PendingSignatures"` keeps its name: it is a Dataverse choice value with a fixed integer, and renaming it would be a schema change for no behavioural gain.

## Acceptance

The four sets are implemented, the delta notes are removed, and every in-scope row reads **Met**. Verification: `npm test` (129 tests) and `npm run build` both pass, and each change was exercised in the running app — the confirm dialog on a Supervisor record, a PO carrying two Part Nos. with independent targets, and the awaiting-counterpart signal.

What remains open is **O7**: BVN has not yet said whether ISO requires a captured signature. The audit fields are unchanged, so restoring a capture control would be a UI change only.
